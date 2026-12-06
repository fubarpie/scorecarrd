import {
  evaluateBatch,
  hasFreeleechFlag,
  isKnownPrivateTracker,
  normalizeRuntimeMinutes,
  parseCodecFromTitle,
  parseResolution,
  type EvaluationResult,
  type ReleaseCandidate,
  type UtilityWeights,
} from '../shared/scoringEngine.ts';
import {
  fetchArrIndexers,
  fetchArrReleases,
  fetchArrWanted,
  grabArrRelease,
} from './arrClient.ts';
import {
  getDaemonConfig,
  getIndexerOverrideMap,
  getInstanceById,
  getWeights,
  insertDecisionLog,
  listIndexersForInstance,
  listInstances,
  upsertIndexerOverride,
  type ArrInstanceRecord,
  type DecisionLogRecord,
  type IndexerOverrideRecord,
} from './db.ts';
import {
  MOCK_INDEXERS,
  MOCK_INSTANCES,
  MOCK_WANTED_ITEMS,
  getMockReleasesForItem,
  type RawArrIndexer,
  type RawArrRelease,
  type WantedMediaItem,
} from './mockArr.ts';

export interface DaemonRuntimeStatus {
  isScanning: boolean;
  lastScanAt: string | null;
  lastScanDurationMs: number | null;
  lastScanMessage: string | null;
  nextScanAt: string | null;
}

const runtimeStatus: DaemonRuntimeStatus = {
  isScanning: false,
  lastScanAt: null,
  lastScanDurationMs: null,
  lastScanMessage: null,
  nextScanAt: null,
};

let timerHandle: ReturnType<typeof setInterval> | null = null;

export function getDaemonRuntimeStatus(): DaemonRuntimeStatus {
  return { ...runtimeStatus };
}

export function ensureMockIndexersSynced(): void {
  for (const mockInst of MOCK_INSTANCES) {
    const existing = listIndexersForInstance(
      mockInst.id,
      mockInst.name,
      mockInst.type
    );
    if (existing.length === 0) {
      const rawList = MOCK_INDEXERS[mockInst.id] || [];
      syncRawIndexersToDb(mockInst.id, rawList);
    }
  }
}

function syncRawIndexersToDb(
  instanceId: number,
  rawIndexers: RawArrIndexer[]
): void {
  for (const idx of rawIndexers) {
    const guessedPrivate = isKnownPrivateTracker(idx.name, idx.tags);
    upsertIndexerOverride({
      instanceId,
      indexerId: idx.id,
      name: idx.name,
      protocol: idx.protocol,
      isPrivate: guessedPrivate,
      defaultFreeleech: false,
      enableRss: idx.enableRss,
      enableAutomaticSearch: idx.enableAutomaticSearch,
      enableInteractiveSearch: idx.enableInteractiveSearch,
    });
  }
}

export async function syncInstanceIndexers(
  instanceId: number
): Promise<IndexerOverrideRecord[]> {
  if (instanceId < 0) {
    const mockInst = MOCK_INSTANCES.find((m) => m.id === instanceId);
    if (!mockInst) throw new Error('Mock instance not found');
    const rawList = MOCK_INDEXERS[mockInst.id] || [];
    syncRawIndexersToDb(mockInst.id, rawList);
    return listIndexersForInstance(mockInst.id, mockInst.name, mockInst.type);
  }

  const inst = getInstanceById(instanceId);
  if (!inst) throw new Error('Instance not found');
  const rawList = await fetchArrIndexers(inst);
  syncRawIndexersToDb(inst.id, rawList);
  return listIndexersForInstance(inst.id, inst.name, inst.type);
}

export async function syncAllIndexers(): Promise<IndexerOverrideRecord[]> {
  const cfg = getDaemonConfig();
  const realInstances = listInstances().filter((i) => i.enabled);
  const all: IndexerOverrideRecord[] = [];

  for (const inst of realInstances) {
    try {
      const synced = await syncInstanceIndexers(inst.id);
      all.push(...synced);
    } catch (err) {
      console.error(
        `[Scorecarrd] Failed syncing indexers for ${inst.name}:`,
        err instanceof Error ? err.message : err
      );
      all.push(...listIndexersForInstance(inst.id, inst.name, inst.type));
    }
  }

  if (cfg.demoMode) {
    ensureMockIndexersSynced();
    for (const mockInst of MOCK_INSTANCES) {
      all.push(
        ...listIndexersForInstance(mockInst.id, mockInst.name, mockInst.type)
      );
    }
  }

  return all;
}

export function listAllSyncedIndexers(): IndexerOverrideRecord[] {
  const cfg = getDaemonConfig();
  const realInstances = listInstances();
  const all: IndexerOverrideRecord[] = [];
  for (const inst of realInstances) {
    all.push(...listIndexersForInstance(inst.id, inst.name, inst.type));
  }
  if (cfg.demoMode) {
    ensureMockIndexersSynced();
    for (const mockInst of MOCK_INSTANCES) {
      all.push(
        ...listIndexersForInstance(mockInst.id, mockInst.name, mockInst.type)
      );
    }
  }
  return all;
}

export function mapRawReleasesToCandidates(
  rawReleases: RawArrRelease[],
  item: {
    instanceId: number;
    runtimeMin: number;
    episodeCount?: number;
    mediaType: 'movie' | 'episode' | 'season';
  }
): ReleaseCandidate[] {
  const overrides = getIndexerOverrideMap(item.instanceId);
  const GB = 1024 * 1024 * 1024;

  return rawReleases.map((r, idx) => {
    const override = overrides.get(r.indexerId);
    const isPrivate = override
      ? override.isPrivate
      : isKnownPrivateTracker(r.indexer, r.indexerFlags);
    const freeleech =
      hasFreeleechFlag(r.indexerFlags) ||
      Boolean(override?.defaultFreeleech);

    const epCount =
      r.episodeNumbers && r.episodeNumbers.length > 0
        ? r.episodeNumbers.length
        : item.episodeCount;
    const isFullSeason =
      Boolean(r.fullSeason) ||
      item.mediaType === 'season' ||
      Boolean(epCount && epCount > 1);

    const normalizedRuntime = normalizeRuntimeMinutes(item.runtimeMin, {
      fullSeason: isFullSeason,
      episodeCount: epCount,
    });

    return {
      id: r.guid || `${item.instanceId}-${r.indexerId}-${idx}`,
      guid: r.guid,
      indexerId: r.indexerId,
      title: r.title,
      indexer: r.indexer,
      protocol: r.protocol || 'torrent',
      sizeGb: Number((r.size / GB).toFixed(3)),
      runtimeMin: normalizedRuntime,
      seeders: r.seeders || 0,
      leechers: r.leechers || 0,
      isPrivate,
      freeleech,
      resolution: parseResolution(r.title, r.quality?.quality?.resolution),
      codec: parseCodecFromTitle(r.title),
      customFormatScore: r.customFormatScore ?? 0,
      fullSeason: isFullSeason,
      episodeCount: epCount,
      seasonNumber: r.seasonNumber,
      episodeNumbers: r.episodeNumbers,
      arrRejected: r.rejected,
      arrRejections: r.rejections,
      arrMovieId: r.movieId,
      arrSeriesId: r.seriesId,
      arrMappedTitle: r.mappedTitle,
    };
  });
}

export async function listWantedAcrossInstances(): Promise<WantedMediaItem[]> {
  const cfg = getDaemonConfig();
  const realInstances = listInstances().filter((i) => i.enabled);
  const results: WantedMediaItem[] = [];

  for (const inst of realInstances) {
    try {
      const items = await fetchArrWanted(inst, cfg.includeCutoffUnmet);
      results.push(...items);
    } catch (err) {
      console.error(
        `[Scorecarrd] Failed fetching wanted items from ${inst.name}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  if (cfg.demoMode) {
    ensureMockIndexersSynced();
    results.push(
      ...MOCK_WANTED_ITEMS.filter(
        (m) => cfg.includeCutoffUnmet || !m.cutoffUnmet
      )
    );
  }

  return results;
}

export async function evaluateWantedItem(
  item: WantedMediaItem,
  customWeights?: UtilityWeights
): Promise<{
  item: WantedMediaItem;
  results: EvaluationResult[];
  winner: EvaluationResult | null;
  spaceSavedGb: number;
  remuxSizeGb: number | null;
}> {
  const weights = customWeights ?? getWeights();
  let rawReleases: RawArrRelease[] = [];

  if (item.instanceId < 0) {
    ensureMockIndexersSynced();
    rawReleases = getMockReleasesForItem(item.instanceId, item.externalId);
  } else {
    const inst = getInstanceById(item.instanceId);
    if (!inst) throw new Error('Instance not found');
    rawReleases = await fetchArrReleases(inst, {
      mediaType: item.mediaType,
      externalId: item.externalId,
      seriesId: item.seriesId,
      seasonNumber: item.seasonNumber,
    });
  }

  const candidates = mapRawReleasesToCandidates(rawReleases, item);
  const targetTitle =
    item.matchTitle ||
    item.title.split(' — ')[0].trim();
  const results = evaluateBatch(candidates, weights, {
    mediaType: item.mediaType,
    title: targetTitle,
    year: item.year || undefined,
    externalId: item.externalId,
    seriesId: item.seriesId,
    seasonNumber: item.seasonNumber,
    episodeNumber: item.episodeNumber,
  });
  const winner =
    results.find((r) => r.eligible && r.meetsGrabThreshold) ?? null;

  const highestCfTorrent = results
    .filter((r) => r.eligible && r.candidate.protocol === 'torrent')
    .sort(
      (a, b) =>
        (b.candidate.customFormatScore ?? 0) -
        (a.candidate.customFormatScore ?? 0)
    )[0]?.candidate;

  const remuxSizeGb = highestCfTorrent ? highestCfTorrent.sizeGb : null;
  const spaceSavedGb =
    winner && remuxSizeGb !== null
      ? Number(Math.max(0, remuxSizeGb - winner.candidate.sizeGb).toFixed(2))
      : 0;

  return {
    item,
    results,
    winner,
    spaceSavedGb,
    remuxSizeGb,
  };
}

export async function grabReleaseOnInstance(
  instanceId: number,
  guid: string,
  indexerId: number,
  context?: {
    title: string;
    mediaType: 'movie' | 'episode' | 'season';
    externalId: string;
    runtimeMin: number;
    results: EvaluationResult[];
    picked: EvaluationResult;
    remuxSizeGb: number | null;
    spaceSavedGb: number;
    isManual?: boolean;
  }
): Promise<{ dryRun: boolean; grabbed: boolean; message: string; log?: DecisionLogRecord }> {
  const cfg = getDaemonConfig();
  let instanceName = 'Demo Instance';

  if (instanceId < 0) {
    const mockInst = MOCK_INSTANCES.find((m) => m.id === instanceId);
    instanceName = mockInst?.name ?? 'Demo *arr';
  } else {
    const inst = getInstanceById(instanceId);
    if (!inst) throw new Error('Instance not found');
    instanceName = inst.name;
    if (!cfg.dryRun || context?.isManual) {
      await grabArrRelease(inst, guid, indexerId);
    }
  }

  const isDry = cfg.dryRun && !context?.isManual;
  const action = context?.isManual
    ? 'manual_grab'
    : isDry
      ? 'dry_run_pick'
      : 'grabbed';

  let log: DecisionLogRecord | undefined;
  if (context) {
    log = insertDecisionLog({
      instanceId,
      instanceName,
      mediaType: context.mediaType,
      externalId: context.externalId,
      title: context.title,
      runtimeMin: context.runtimeMin,
      action,
      winnerTitle: context.picked.candidate.title,
      winnerIndexer: context.picked.candidate.indexer,
      winnerScore: Number(context.picked.totalScore.toFixed(2)),
      winnerSizeGb: context.picked.candidate.sizeGb,
      remuxSizeGb: context.remuxSizeGb,
      spaceSavedGb: context.spaceSavedGb,
      evaluatedCount: context.results.length,
      candidates: context.results,
    });
  }

  return {
    dryRun: isDry,
    grabbed: !isDry,
    message: isDry
      ? `[DRY-RUN] Would grab "${context?.picked.candidate.title}"`
      : `Grabbed "${context?.picked.candidate.title}" via ${instanceName}`,
    log,
  };
}

export async function runDaemonScan(reason: string = 'scheduled'): Promise<{
  skipped: boolean;
  evaluatedItems: number;
  decisionsLogged: number;
  message: string;
}> {
  if (runtimeStatus.isScanning) {
    return {
      skipped: true,
      evaluatedItems: 0,
      decisionsLogged: 0,
      message: 'Scan already in progress (concurrency lock active)',
    };
  }

  const cfg = getDaemonConfig();
  if (!cfg.enabled && reason === 'scheduled') {
    return {
      skipped: true,
      evaluatedItems: 0,
      decisionsLogged: 0,
      message: 'Daemon paused',
    };
  }

  runtimeStatus.isScanning = true;
  const started = Date.now();
  let evaluatedItems = 0;
  let decisionsLogged = 0;

  try {
    const weights = getWeights();
    const wanted = await listWantedAcrossInstances();

    for (const item of wanted) {
      evaluatedItems += 1;
      try {
        const evalOut = await evaluateWantedItem(item, weights);
        if (evalOut.winner) {
          const prefix = cfg.dryRun ? '[DRY-RUN]' : '[LIVE GRAB]';
          console.log(
            `${prefix} ${item.title} -> ${evalOut.winner.candidate.title} (${evalOut.winner.candidate.indexer}, score=${evalOut.winner.totalScore.toFixed(1)})`
          );

          if (!cfg.dryRun && item.instanceId > 0 && evalOut.winner.candidate.guid) {
            const inst = getInstanceById(item.instanceId);
            if (inst) {
              await grabArrRelease(
                inst,
                evalOut.winner.candidate.guid,
                evalOut.winner.candidate.indexerId || 0
              );
            }
          }

          insertDecisionLog({
            instanceId: item.instanceId,
            instanceName: item.instanceName,
            mediaType: item.mediaType,
            externalId: String(item.externalId),
            title: item.title,
            runtimeMin:
              evalOut.winner.candidate.runtimeMin || item.runtimeMin,
            action: cfg.dryRun ? 'dry_run_pick' : 'grabbed',
            winnerTitle: evalOut.winner.candidate.title,
            winnerIndexer: evalOut.winner.candidate.indexer,
            winnerScore: Number(evalOut.winner.totalScore.toFixed(2)),
            winnerSizeGb: evalOut.winner.candidate.sizeGb,
            remuxSizeGb: evalOut.remuxSizeGb,
            spaceSavedGb: evalOut.spaceSavedGb,
            evaluatedCount: evalOut.results.length,
            candidates: evalOut.results,
          });
          decisionsLogged += 1;
        } else if (evalOut.results.length > 0) {
          insertDecisionLog({
            instanceId: item.instanceId,
            instanceName: item.instanceName,
            mediaType: item.mediaType,
            externalId: String(item.externalId),
            title: item.title,
            runtimeMin: item.runtimeMin,
            action: 'skipped',
            winnerTitle: null,
            winnerIndexer: null,
            winnerScore: null,
            winnerSizeGb: null,
            remuxSizeGb: evalOut.remuxSizeGb,
            spaceSavedGb: 0,
            evaluatedCount: evalOut.results.length,
            candidates: evalOut.results,
          });
          decisionsLogged += 1;
        }
      } catch (err) {
        console.error(
          `[Scorecarrd] Error evaluating ${item.title}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    const durationMs = Date.now() - started;
    runtimeStatus.lastScanAt = new Date().toISOString();
    runtimeStatus.lastScanDurationMs = durationMs;
    const modeLabel = cfg.dryRun ? 'Dry-Run' : 'Live Grab';
    runtimeStatus.lastScanMessage =
      evaluatedItems === 0
        ? `${modeLabel} scan complete: no wanted items queued (connect an *arr instance or enable Demo Mode)`
        : `${modeLabel} scan (${reason}) evaluated ${evaluatedItems} items and logged ${decisionsLogged} decisions in ${durationMs}ms`;

    return {
      skipped: false,
      evaluatedItems,
      decisionsLogged,
      message: runtimeStatus.lastScanMessage,
    };
  } finally {
    runtimeStatus.isScanning = false;
    scheduleNextTickLabel();
  }
}

function scheduleNextTickLabel(): void {
  const cfg = getDaemonConfig();
  if (cfg.enabled) {
    runtimeStatus.nextScanAt = new Date(
      Date.now() + cfg.pollIntervalMin * 60_000
    ).toISOString();
  } else {
    runtimeStatus.nextScanAt = null;
  }
}

export function restartDaemonScheduler(): void {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  const cfg = getDaemonConfig();
  scheduleNextTickLabel();
  if (cfg.enabled) {
    const intervalMs = Math.max(cfg.pollIntervalMin, 1) * 60_000;
    timerHandle = setInterval(() => {
      void runDaemonScan('scheduled');
    }, intervalMs);
  }
}

export async function triggerWebhookEvaluation(payload: Record<string, unknown>): Promise<{
  queued: boolean;
  matchedTitle: string | null;
  scanResult: Awaited<ReturnType<typeof runDaemonScan>>;
}> {
  const movie = payload.movie as Record<string, unknown> | undefined;
  const series = payload.series as Record<string, unknown> | undefined;
  const media = payload.media as Record<string, unknown> | undefined;
  const subject =
    (typeof payload.subject === 'string' && payload.subject) ||
    (typeof movie?.title === 'string' && movie.title) ||
    (typeof series?.title === 'string' && series.title) ||
    (typeof media?.tmdbId === 'string' && `TMDB:${media.tmdbId}`) ||
    null;

  const scanResult = await runDaemonScan('webhook');
  return {
    queued: true,
    matchedTitle: subject,
    scanResult,
  };
}
