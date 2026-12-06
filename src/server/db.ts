import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_WEIGHTS,
  type EvaluationResult,
  type UtilityWeights,
} from '../shared/scoringEngine.ts';

export type ArrType = 'radarr' | 'sonarr';

export interface ArrInstanceRecord {
  id: number;
  type: ArrType;
  name: string;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
  lastTestedAt: string | null;
  lastVersion: string | null;
  lastStatus: string | null;
  createdAt: string;
}

export interface MaskedArrInstance {
  id: number;
  type: ArrType;
  name: string;
  baseUrl: string;
  apiKey: string;
  hasApiKey: boolean;
  enabled: boolean;
  lastTestedAt: string | null;
  lastVersion: string | null;
  lastStatus: string | null;
  createdAt: string;
}

export interface IndexerOverrideRecord {
  id: number;
  instanceId: number;
  instanceName: string;
  instanceType: ArrType;
  indexerId: number;
  name: string;
  protocol: string;
  isPrivate: boolean;
  defaultFreeleech: boolean;
  enableRss: boolean;
  enableAutomaticSearch: boolean;
  enableInteractiveSearch: boolean;
  updatedAt: string;
}

export interface DaemonConfig {
  enabled: boolean;
  dryRun: boolean;
  pollIntervalMin: number;
  includeCutoffUnmet: boolean;
  demoMode: boolean;
  maxGrabsPerScan: number;
  maxActiveDownloads: number;
  grabDelaySec: number;
}

export interface DecisionLogRecord {
  id: number;
  instanceId: number;
  instanceName: string;
  mediaType: 'movie' | 'episode' | 'season';
  externalId: string;
  title: string;
  runtimeMin: number;
  action: 'dry_run_pick' | 'grabbed' | 'manual_grab' | 'skipped' | 'error';
  winnerTitle: string | null;
  winnerIndexer: string | null;
  winnerScore: number | null;
  winnerSizeGb: number | null;
  remuxSizeGb: number | null;
  spaceSavedGb: number;
  evaluatedCount: number;
  errorMessage?: string | null;
  candidates: EvaluationResult[];
  createdAt: string;
}

export interface ConfigBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  weights: UtilityWeights;
  daemonConfig: DaemonConfig;
  instances: Array<{
    type: ArrType;
    name: string;
    baseUrl: string;
    apiKey: string;
    enabled: boolean;
    indexerOverrides?: Array<{
      indexerId: number;
      name: string;
      protocol: string;
      isPrivate: boolean;
      defaultFreeleech: boolean;
      enableRss: boolean;
      enableAutomaticSearch: boolean;
      enableInteractiveSearch: boolean;
    }>;
  }>;
}

export const DEFAULT_DAEMON_CONFIG: DaemonConfig = {
  enabled: true,
  dryRun: true,
  pollIntervalMin: 30,
  includeCutoffUnmet: false,
  demoMode: false,
  maxGrabsPerScan: 10,
  maxActiveDownloads: 8,
  grabDelaySec: 3,
};

export const configDir = path.resolve(process.env.CONFIG_DIR || './data');
fs.mkdirSync(configDir, { recursive: true });
export const dbPath = path.join(configDir, 'scorecarrd.db');
const backupFilePath = path.join(configDir, 'scorecarrd.config.json');

// Migrate legacy ./data/scorecarrd.db if CONFIG_DIR points elsewhere and target DB does not exist yet
const legacyDbPath = path.resolve('./data/scorecarrd.db');
if (!fs.existsSync(dbPath) && legacyDbPath !== dbPath && fs.existsSync(legacyDbPath)) {
  try {
    fs.copyFileSync(legacyDbPath, dbPath);
    console.log(`[Scorecarrd] Migrated existing database from ${legacyDbPath} to ${dbPath}`);
  } catch (err) {
    console.warn('[Scorecarrd] Legacy DB migration skipped:', err instanceof Error ? err.message : err);
  }
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS instances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('radarr', 'sonarr')),
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    api_key TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_tested_at TEXT,
    last_version TEXT,
    last_status TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS indexer_overrides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id INTEGER NOT NULL,
    indexer_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    protocol TEXT NOT NULL,
    is_private INTEGER NOT NULL DEFAULT 0,
    default_freeleech INTEGER NOT NULL DEFAULT 0,
    enable_rss INTEGER NOT NULL DEFAULT 0,
    enable_automatic_search INTEGER NOT NULL DEFAULT 0,
    enable_interactive_search INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    UNIQUE(instance_id, indexer_id)
  );

  CREATE TABLE IF NOT EXISTS decision_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id INTEGER NOT NULL,
    instance_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    runtime_min INTEGER NOT NULL,
    action TEXT NOT NULL,
    winner_title TEXT,
    winner_indexer TEXT,
    winner_score REAL,
    winner_size_gb REAL,
    remux_size_gb REAL,
    space_saved_gb REAL NOT NULL DEFAULT 0,
    evaluated_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    candidates_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Schema migration for existing DBs missing error_message
const logColumns = db.prepare('PRAGMA table_info(decision_logs)').all() as Array<{ name: string }>;
if (!logColumns.some((c) => c.name === 'error_message')) {
  db.exec('ALTER TABLE decision_logs ADD COLUMN error_message TEXT');
}
db.exec(
  'CREATE INDEX IF NOT EXISTS idx_decision_logs_lookup ON decision_logs(instance_id, external_id, action)'
);

function nowIso(): string {
  return new Date().toISOString();
}

function flushWalAndWriteBackup(): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    const payload = exportBackupSnapshot();
    const tmpPath = `${backupFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(tmpPath, backupFilePath);
  } catch (err) {
    console.warn(
      '[Scorecarrd] Failed flushing WAL / writing backup snapshot:',
      err instanceof Error ? err.message : err
    );
  }
}

export function closeDatabaseCleanly(): void {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
  } catch {
    // already closed
  }
}

export function getWeights(): UtilityWeights {
  const row = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('weights') as { value_json: string } | undefined;
  if (!row) {
    saveWeights(DEFAULT_WEIGHTS);
    return { ...DEFAULT_WEIGHTS };
  }
  try {
    return { ...DEFAULT_WEIGHTS, ...JSON.parse(row.value_json) };
  } catch {
    return { ...DEFAULT_WEIGHTS };
  }
}

export function saveWeights(weights: UtilityWeights): UtilityWeights {
  const merged = { ...DEFAULT_WEIGHTS, ...weights };
  db.prepare(
    `INSERT INTO settings (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run('weights', JSON.stringify(merged), nowIso());
  flushWalAndWriteBackup();
  return merged;
}

export function getDaemonConfig(): DaemonConfig {
  const row = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('daemon_config') as { value_json: string } | undefined;
  if (!row) {
    saveDaemonConfig(DEFAULT_DAEMON_CONFIG);
    return { ...DEFAULT_DAEMON_CONFIG };
  }
  try {
    return { ...DEFAULT_DAEMON_CONFIG, ...JSON.parse(row.value_json) };
  } catch {
    return { ...DEFAULT_DAEMON_CONFIG };
  }
}

export function saveDaemonConfig(
  patch: Partial<DaemonConfig>
): DaemonConfig {
  const existingRow = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('daemon_config') as { value_json: string } | undefined;
  let current = { ...DEFAULT_DAEMON_CONFIG };
  if (existingRow) {
    try {
      current = { ...current, ...JSON.parse(existingRow.value_json) };
    } catch {
      // ignore corrupt JSON
    }
  }
  const merged: DaemonConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    dryRun: typeof patch.dryRun === 'boolean' ? patch.dryRun : current.dryRun,
    pollIntervalMin:
      typeof patch.pollIntervalMin === 'number' && patch.pollIntervalMin >= 1
        ? Math.min(Math.round(patch.pollIntervalMin), 1440)
        : current.pollIntervalMin,
    includeCutoffUnmet:
      typeof patch.includeCutoffUnmet === 'boolean'
        ? patch.includeCutoffUnmet
        : current.includeCutoffUnmet,
    demoMode:
      typeof patch.demoMode === 'boolean' ? patch.demoMode : current.demoMode,
    maxGrabsPerScan:
      typeof patch.maxGrabsPerScan === 'number' &&
      Number.isFinite(patch.maxGrabsPerScan)
        ? Math.min(Math.max(Math.round(patch.maxGrabsPerScan), 0), 100)
        : current.maxGrabsPerScan,
    maxActiveDownloads:
      typeof patch.maxActiveDownloads === 'number' &&
      Number.isFinite(patch.maxActiveDownloads)
        ? Math.min(Math.max(Math.round(patch.maxActiveDownloads), 0), 100)
        : current.maxActiveDownloads,
    grabDelaySec:
      typeof patch.grabDelaySec === 'number' &&
      Number.isFinite(patch.grabDelaySec)
        ? Math.min(Math.max(Math.round(patch.grabDelaySec), 0), 60)
        : current.grabDelaySec,
  };
  db.prepare(
    `INSERT INTO settings (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run('daemon_config', JSON.stringify(merged), nowIso());
  flushWalAndWriteBackup();
  return merged;
}

function mapInstanceRow(row: Record<string, unknown>): ArrInstanceRecord {
  return {
    id: Number(row.id),
    type: row.type === 'sonarr' ? 'sonarr' : 'radarr',
    name: String(row.name),
    baseUrl: String(row.base_url),
    apiKey: String(row.api_key),
    enabled: Boolean(row.enabled),
    lastTestedAt: row.last_tested_at ? String(row.last_tested_at) : null,
    lastVersion: row.last_version ? String(row.last_version) : null,
    lastStatus: row.last_status ? String(row.last_status) : null,
    createdAt: String(row.created_at),
  };
}

export function maskInstance(inst: ArrInstanceRecord): MaskedArrInstance {
  return {
    id: inst.id,
    type: inst.type,
    name: inst.name,
    baseUrl: inst.baseUrl,
    apiKey: '••••••••',
    hasApiKey: Boolean(inst.apiKey),
    enabled: inst.enabled,
    lastTestedAt: inst.lastTestedAt,
    lastVersion: inst.lastVersion,
    lastStatus: inst.lastStatus,
    createdAt: inst.createdAt,
  };
}

export function listInstances(): ArrInstanceRecord[] {
  const rows = db
    .prepare('SELECT * FROM instances ORDER BY id ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapInstanceRow);
}

export function getInstanceById(id: number): ArrInstanceRecord | null {
  const row = db
    .prepare('SELECT * FROM instances WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapInstanceRow(row) : null;
}

export function createInstance(input: {
  type: ArrType;
  name: string;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
  lastVersion?: string | null;
  lastStatus?: string | null;
}): ArrInstanceRecord {
  const now = nowIso();
  const res = db
    .prepare(
      `INSERT INTO instances (type, name, base_url, api_key, enabled, last_tested_at, last_version, last_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.type,
      input.name,
      input.baseUrl,
      input.apiKey,
      input.enabled ? 1 : 0,
      input.lastVersion ? now : null,
      input.lastVersion ?? null,
      input.lastStatus ?? null,
      now
    );
  const created = getInstanceById(Number(res.lastInsertRowid))!;
  flushWalAndWriteBackup();
  return created;
}

export function updateInstance(
  id: number,
  input: {
    type?: ArrType;
    name?: string;
    baseUrl?: string;
    apiKey?: string;
    enabled?: boolean;
    lastTestedAt?: string | null;
    lastVersion?: string | null;
    lastStatus?: string | null;
  }
): ArrInstanceRecord | null {
  const existing = getInstanceById(id);
  if (!existing) return null;

  const nextApiKey =
    input.apiKey && input.apiKey !== '••••••••'
      ? input.apiKey
      : existing.apiKey;

  db.prepare(
    `UPDATE instances
     SET type = ?, name = ?, base_url = ?, api_key = ?, enabled = ?, last_tested_at = ?, last_version = ?, last_status = ?
     WHERE id = ?`
  ).run(
    input.type ?? existing.type,
    input.name ?? existing.name,
    input.baseUrl ?? existing.baseUrl,
    nextApiKey,
    typeof input.enabled === 'boolean' ? (input.enabled ? 1 : 0) : (existing.enabled ? 1 : 0),
    input.lastTestedAt !== undefined ? input.lastTestedAt : existing.lastTestedAt,
    input.lastVersion !== undefined ? input.lastVersion : existing.lastVersion,
    input.lastStatus !== undefined ? input.lastStatus : existing.lastStatus,
    id
  );
  const updated = getInstanceById(id);
  flushWalAndWriteBackup();
  return updated;
}

export function deleteInstance(id: number): boolean {
  db.prepare('DELETE FROM indexer_overrides WHERE instance_id = ?').run(id);
  const res = db.prepare('DELETE FROM instances WHERE id = ?').run(id);
  if (res.changes > 0) {
    flushWalAndWriteBackup();
  }
  return res.changes > 0;
}

export function upsertIndexerOverride(input: {
  instanceId: number;
  indexerId: number;
  name: string;
  protocol: string;
  isPrivate: boolean;
  defaultFreeleech?: boolean;
  enableRss: boolean;
  enableAutomaticSearch: boolean;
  enableInteractiveSearch: boolean;
}): void {
  const existing = db
    .prepare(
      'SELECT is_private, default_freeleech FROM indexer_overrides WHERE instance_id = ? AND indexer_id = ?'
    )
    .get(input.instanceId, input.indexerId) as
    | { is_private: number; default_freeleech: number }
    | undefined;

  const isPrivate = existing ? Boolean(existing.is_private) : input.isPrivate;
  const defaultFreeleech = existing
    ? Boolean(existing.default_freeleech)
    : Boolean(input.defaultFreeleech);

  db.prepare(
    `INSERT INTO indexer_overrides (
       instance_id, indexer_id, name, protocol, is_private, default_freeleech,
       enable_rss, enable_automatic_search, enable_interactive_search, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(instance_id, indexer_id) DO UPDATE SET
       name = excluded.name,
       protocol = excluded.protocol,
       enable_rss = excluded.enable_rss,
       enable_automatic_search = excluded.enable_automatic_search,
       enable_interactive_search = excluded.enable_interactive_search,
       updated_at = excluded.updated_at`
  ).run(
    input.instanceId,
    input.indexerId,
    input.name,
    input.protocol,
    isPrivate ? 1 : 0,
    defaultFreeleech ? 1 : 0,
    input.enableRss ? 1 : 0,
    input.enableAutomaticSearch ? 1 : 0,
    input.enableInteractiveSearch ? 1 : 0,
    nowIso()
  );
}

export function listIndexersForInstance(
  instanceId: number,
  instanceName: string,
  instanceType: ArrType
): IndexerOverrideRecord[] {
  const rows = db
    .prepare(
      'SELECT * FROM indexer_overrides WHERE instance_id = ? ORDER BY name ASC'
    )
    .all(instanceId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    instanceId: Number(r.instance_id),
    instanceName,
    instanceType,
    indexerId: Number(r.indexer_id),
    name: String(r.name),
    protocol: String(r.protocol),
    isPrivate: Boolean(r.is_private),
    defaultFreeleech: Boolean(r.default_freeleech),
    enableRss: Boolean(r.enable_rss),
    enableAutomaticSearch: Boolean(r.enable_automatic_search),
    enableInteractiveSearch: Boolean(r.enable_interactive_search),
    updatedAt: String(r.updated_at),
  }));
}

export function updateIndexerOverride(
  id: number,
  patch: { isPrivate?: boolean; defaultFreeleech?: boolean }
): boolean {
  const row = db
    .prepare('SELECT is_private, default_freeleech FROM indexer_overrides WHERE id = ?')
    .get(id) as { is_private: number; default_freeleech: number } | undefined;
  if (!row) return false;
  const nextPrivate =
    typeof patch.isPrivate === 'boolean' ? patch.isPrivate : Boolean(row.is_private);
  const nextFreeleech =
    typeof patch.defaultFreeleech === 'boolean'
      ? patch.defaultFreeleech
      : Boolean(row.default_freeleech);
  db.prepare(
    'UPDATE indexer_overrides SET is_private = ?, default_freeleech = ?, updated_at = ? WHERE id = ?'
  ).run(nextPrivate ? 1 : 0, nextFreeleech ? 1 : 0, nowIso(), id);
  flushWalAndWriteBackup();
  return true;
}

export function getIndexerOverrideMap(instanceId: number): Map<
  number,
  { isPrivate: boolean; defaultFreeleech: boolean; name: string }
> {
  const rows = db
    .prepare(
      'SELECT indexer_id, is_private, default_freeleech, name FROM indexer_overrides WHERE instance_id = ?'
    )
    .all(instanceId) as Array<{
    indexer_id: number;
    is_private: number;
    default_freeleech: number;
    name: string;
  }>;
  const map = new Map<
    number,
    { isPrivate: boolean; defaultFreeleech: boolean; name: string }
  >();
  for (const r of rows) {
    map.set(r.indexer_id, {
      isPrivate: Boolean(r.is_private),
      defaultFreeleech: Boolean(r.default_freeleech),
      name: r.name,
    });
  }
  return map;
}

export function deleteDryRunLogsForItem(
  instanceId: number,
  externalId: string
): void {
  db.prepare(
    `DELETE FROM decision_logs
     WHERE instance_id = ? AND external_id = ? AND action = 'dry_run_pick'`
  ).run(instanceId, externalId);
}

export function clearDecisionLogs(mode: 'all' | 'dry_run' = 'all'): number {
  const res =
    mode === 'dry_run'
      ? db
          .prepare(`DELETE FROM decision_logs WHERE action = 'dry_run_pick'`)
          .run()
      : db.prepare('DELETE FROM decision_logs').run();
  return res.changes;
}

export function insertDecisionLog(entry: {
  instanceId: number;
  instanceName: string;
  mediaType: 'movie' | 'episode' | 'season';
  externalId: string;
  title: string;
  runtimeMin: number;
  action: 'dry_run_pick' | 'grabbed' | 'manual_grab' | 'skipped' | 'error';
  winnerTitle: string | null;
  winnerIndexer: string | null;
  winnerScore: number | null;
  winnerSizeGb: number | null;
  remuxSizeGb: number | null;
  spaceSavedGb: number;
  evaluatedCount: number;
  errorMessage?: string | null;
  candidates: EvaluationResult[];
}): DecisionLogRecord {
  const now = nowIso();
  const res = db
    .prepare(
      `INSERT INTO decision_logs (
        instance_id, instance_name, media_type, external_id, title, runtime_min,
        action, winner_title, winner_indexer, winner_score, winner_size_gb,
        remux_size_gb, space_saved_gb, evaluated_count, error_message, candidates_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      entry.instanceId,
      entry.instanceName,
      entry.mediaType,
      entry.externalId,
      entry.title,
      entry.runtimeMin,
      entry.action,
      entry.winnerTitle,
      entry.winnerIndexer,
      entry.winnerScore,
      entry.winnerSizeGb,
      entry.remuxSizeGb,
      entry.spaceSavedGb,
      entry.evaluatedCount,
      entry.errorMessage ?? null,
      JSON.stringify(entry.candidates.slice(0, 12)),
      now
    );

  // Keep SQLite compact over long-running deployments by pruning beyond the newest 250 decision records
  db.prepare(
    `DELETE FROM decision_logs
     WHERE id NOT IN (SELECT id FROM decision_logs ORDER BY id DESC LIMIT 250)`
  ).run();

  return {
    id: Number(res.lastInsertRowid),
    ...entry,
    createdAt: now,
  };
}

export function listDecisionLogs(limit = 100): DecisionLogRecord[] {
  const rows = db
    .prepare('SELECT * FROM decision_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as Record<string, unknown>[];
  return rows.map((r) => {
    let candidates: EvaluationResult[] = [];
    try {
      candidates = JSON.parse(String(r.candidates_json));
    } catch {
      candidates = [];
    }
    return {
      id: Number(r.id),
      instanceId: Number(r.instance_id),
      instanceName: String(r.instance_name),
      mediaType: (r.media_type as 'movie' | 'episode' | 'season') || 'movie',
      externalId: String(r.external_id),
      title: String(r.title),
      runtimeMin: Number(r.runtime_min),
      action: r.action as DecisionLogRecord['action'],
      winnerTitle: r.winner_title ? String(r.winner_title) : null,
      winnerIndexer: r.winner_indexer ? String(r.winner_indexer) : null,
      winnerScore: r.winner_score !== null ? Number(r.winner_score) : null,
      winnerSizeGb: r.winner_size_gb !== null ? Number(r.winner_size_gb) : null,
      remuxSizeGb: r.remux_size_gb !== null ? Number(r.remux_size_gb) : null,
      spaceSavedGb: Number(r.space_saved_gb || 0),
      evaluatedCount: Number(r.evaluated_count || 0),
      errorMessage: r.error_message ? String(r.error_message) : null,
      candidates,
      createdAt: String(r.created_at),
    };
  });
}

export function getDecisionStats(): {
  totalEvaluated: number;
  totalPicks: number;
  totalSpaceSavedGb: number;
} {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(evaluated_count), 0) AS total_evaluated,
         COALESCE(SUM(CASE WHEN action IN ('dry_run_pick', 'grabbed', 'manual_grab') THEN 1 ELSE 0 END), 0) AS total_picks,
         COALESCE(SUM(space_saved_gb), 0) AS total_space_saved
       FROM decision_logs`
    )
    .get() as {
    total_evaluated: number;
    total_picks: number;
    total_space_saved: number;
  };
  return {
    totalEvaluated: Number(row.total_evaluated || 0),
    totalPicks: Number(row.total_picks || 0),
    totalSpaceSavedGb: Number(Number(row.total_space_saved || 0).toFixed(2)),
  };
}

export function exportBackupSnapshot(): ConfigBackupPayload {
  const weightsRow = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('weights') as { value_json: string } | undefined;
  const daemonRow = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('daemon_config') as { value_json: string } | undefined;

  const weights = weightsRow
    ? { ...DEFAULT_WEIGHTS, ...JSON.parse(weightsRow.value_json) }
    : { ...DEFAULT_WEIGHTS };
  const daemonConfig = daemonRow
    ? { ...DEFAULT_DAEMON_CONFIG, ...JSON.parse(daemonRow.value_json) }
    : { ...DEFAULT_DAEMON_CONFIG };

  const allInstances = listInstances();
  return {
    schemaVersion: 1,
    exportedAt: nowIso(),
    weights,
    daemonConfig,
    instances: allInstances.map((inst) => ({
      type: inst.type,
      name: inst.name,
      baseUrl: inst.baseUrl,
      apiKey: inst.apiKey,
      enabled: inst.enabled,
      indexerOverrides: listIndexersForInstance(
        inst.id,
        inst.name,
        inst.type
      ).map((idx) => ({
        indexerId: idx.indexerId,
        name: idx.name,
        protocol: idx.protocol,
        isPrivate: idx.isPrivate,
        defaultFreeleech: idx.defaultFreeleech,
        enableRss: idx.enableRss,
        enableAutomaticSearch: idx.enableAutomaticSearch,
        enableInteractiveSearch: idx.enableInteractiveSearch,
      })),
    })),
  };
}

export function importBackupSnapshot(payload: Partial<ConfigBackupPayload>): {
  restoredInstances: number;
} {
  if (payload.weights) {
    const merged = { ...DEFAULT_WEIGHTS, ...payload.weights };
    db.prepare(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run('weights', JSON.stringify(merged), nowIso());
  }

  if (payload.daemonConfig) {
    const merged = { ...DEFAULT_DAEMON_CONFIG, ...payload.daemonConfig };
    db.prepare(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run('daemon_config', JSON.stringify(merged), nowIso());
  }

  let restoredInstances = 0;
  if (Array.isArray(payload.instances)) {
    const existing = listInstances();
    for (const item of payload.instances) {
      if (
        (item.type !== 'radarr' && item.type !== 'sonarr') ||
        !item.name ||
        !item.baseUrl ||
        !item.apiKey
      ) {
        continue;
      }
      const cleanUrl = String(item.baseUrl).trim().replace(/\/+$/, '');
      const match = existing.find(
        (e) => e.type === item.type && e.baseUrl.toLowerCase() === cleanUrl.toLowerCase()
      );
      let targetInstanceId: number;
      if (match) {
        db.prepare(
          'UPDATE instances SET name = ?, api_key = ?, enabled = ? WHERE id = ?'
        ).run(item.name, item.apiKey, item.enabled !== false ? 1 : 0, match.id);
        targetInstanceId = match.id;
      } else {
        const now = nowIso();
        const ins = db
          .prepare(
            `INSERT INTO instances (type, name, base_url, api_key, enabled, last_status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            item.type,
            item.name,
            cleanUrl,
            item.apiKey,
            item.enabled !== false ? 1 : 0,
            'restored',
            now
          );
        targetInstanceId = Number(ins.lastInsertRowid);
        restoredInstances += 1;
      }

      if (Array.isArray(item.indexerOverrides)) {
        for (const ov of item.indexerOverrides) {
          db.prepare(
            `INSERT INTO indexer_overrides (
               instance_id, indexer_id, name, protocol, is_private, default_freeleech,
               enable_rss, enable_automatic_search, enable_interactive_search, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(instance_id, indexer_id) DO UPDATE SET
               is_private = excluded.is_private,
               default_freeleech = excluded.default_freeleech,
               updated_at = excluded.updated_at`
          ).run(
            targetInstanceId,
            Number(ov.indexerId),
            String(ov.name || `Indexer ${ov.indexerId}`),
            String(ov.protocol || 'torrent'),
            ov.isPrivate ? 1 : 0,
            ov.defaultFreeleech ? 1 : 0,
            ov.enableRss ? 1 : 0,
            ov.enableAutomaticSearch ? 1 : 0,
            ov.enableInteractiveSearch !== false ? 1 : 0,
            nowIso()
          );
        }
      }
    }
  }

  flushWalAndWriteBackup();
  return { restoredInstances };
}

// Auto-restore from backup JSON if DB lost state on boot (survives DB file loss across updates when CONFIG_DIR is mounted)
const hasAnySettings = Boolean(
  db.prepare('SELECT 1 FROM settings LIMIT 1').get()
);
if (listInstances().length === 0 && fs.existsSync(backupFilePath)) {
  try {
    const raw = fs.readFileSync(backupFilePath, 'utf-8');
    const parsed = JSON.parse(raw) as ConfigBackupPayload;
    const hasBackupInstances =
      Array.isArray(parsed.instances) && parsed.instances.length > 0;
    const shouldRestoreSettingsOnly =
      !hasAnySettings && Boolean(parsed.weights || parsed.daemonConfig);
    if (hasBackupInstances || shouldRestoreSettingsOnly) {
      const result = importBackupSnapshot(parsed);
      console.log(
        `[Scorecarrd] Auto-restored ${result.restoredInstances} instance(s) from ${backupFilePath}`
      );
    }
  } catch (err) {
    console.warn(
      '[Scorecarrd] Auto-restore from backup JSON failed:',
      err instanceof Error ? err.message : err
    );
  }
} else if ((listInstances().length > 0 || hasAnySettings) && !fs.existsSync(backupFilePath)) {
  flushWalAndWriteBackup();
}
