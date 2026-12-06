import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_WEIGHTS,
  evaluateBatch,
  type ReleaseCandidate,
  type UtilityWeights,
} from './src/shared/scoringEngine.ts';
import { testArrConnection, validateArrUrl } from './src/server/arrClient.ts';
import {
  clearDecisionLogs,
  closeDatabaseCleanly,
  configDir,
  createInstance,
  deleteInstance,
  exportBackupSnapshot,
  getDaemonConfig,
  getDecisionStats,
  getInstanceById,
  getWeights,
  importBackupSnapshot,
  listDecisionLogs,
  listInstances,
  maskInstance,
  saveDaemonConfig,
  saveWeights,
  updateIndexerOverride,
  updateInstance,
  type ConfigBackupPayload,
} from './src/server/db.ts';
import {
  ensureMockIndexersSynced,
  evaluateWantedItem,
  getDaemonRuntimeStatus,
  grabReleaseOnInstance,
  listAllSyncedIndexers,
  listWantedAcrossInstances,
  restartDaemonScheduler,
  runDaemonScan,
  stopDaemonScan,
  stopDaemonScheduler,
  syncAllIndexers,
  syncInstanceIndexers,
  triggerWebhookEvaluation,
} from './src/server/daemon.ts';
import { MOCK_INSTANCES, type WantedMediaItem } from './src/server/mockArr.ts';

const APP_VERSION = '0.1.0';

function sanitizeWeights(input: Partial<UtilityWeights>): UtilityWeights {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  return {
    swarmWeight: clamp(input.swarmWeight, 10, 70, DEFAULT_WEIGHTS.swarmWeight),
    halfSatSeeders: clamp(input.halfSatSeeders, 5, 80, DEFAULT_WEIGHTS.halfSatSeeders),
    privateMultiplier: clamp(input.privateMultiplier, 1, 30, DEFAULT_WEIGHTS.privateMultiplier),
    privateTrustBonus: clamp(input.privateTrustBonus, 0, 30, DEFAULT_WEIGHTS.privateTrustBonus),
    freeleechBonus: clamp(input.freeleechBonus, 0, 20, DEFAULT_WEIGHTS.freeleechBonus),
    minPublicSeeders: clamp(input.minPublicSeeders, 1, 25, DEFAULT_WEIGHTS.minPublicSeeders),
    sizeWeight: clamp(input.sizeWeight, 10, 65, DEFAULT_WEIGHTS.sizeWeight),
    sweetSpotGbPerHr: clamp(input.sweetSpotGbPerHr, 1.5, 10.0, DEFAULT_WEIGHTS.sweetSpotGbPerHr),
    bloatToleranceGbPerHr: clamp(input.bloatToleranceGbPerHr, 4, 30, DEFAULT_WEIGHTS.bloatToleranceGbPerHr),
    minQualityGbPerHr: clamp(input.minQualityGbPerHr, 0.5, 3.0, DEFAULT_WEIGHTS.minQualityGbPerHr),
    hevcEfficiencyMult: clamp(input.hevcEfficiencyMult, 1.0, 2.0, DEFAULT_WEIGHTS.hevcEfficiencyMult),
    bonus2160p: clamp(input.bonus2160p, 0, 35, DEFAULT_WEIGHTS.bonus2160p),
    rejectBelow1080p:
      typeof input.rejectBelow1080p === 'boolean'
        ? input.rejectBelow1080p
        : DEFAULT_WEIGHTS.rejectBelow1080p,
    allow720pFallback:
      typeof input.allow720pFallback === 'boolean'
        ? input.allow720pFallback
        : DEFAULT_WEIGHTS.allow720pFallback,
    minGrabScore: clamp(input.minGrabScore, 0, 80, DEFAULT_WEIGHTS.minGrabScore),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'scorecarrd',
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/dashboard', (_req, res) => {
    const daemonConfig = getDaemonConfig();
    const runtime = getDaemonRuntimeStatus();
    const realInstances = listInstances().map(maskInstance);
    const activeInstances = daemonConfig.demoMode
      ? [...realInstances, ...MOCK_INSTANCES]
      : realInstances;
    const stats = getDecisionStats();
    const decisions = listDecisionLogs(100);

    res.json({
      version: APP_VERSION,
      configDir,
      daemonConfig,
      runtime,
      connectedCount: activeInstances.filter((i) => i.enabled).length,
      instances: activeInstances,
      stats,
      decisions,
    });
  });

  app.get('/api/weights', (_req, res) => {
    res.json({ weights: getWeights() });
  });

  app.put('/api/weights', (req, res) => {
    const sanitized = sanitizeWeights(req.body || {});
    const saved = saveWeights(sanitized);
    res.json({ weights: saved });
  });

  app.post('/api/sandbox/evaluate', (req, res) => {
    const weights = sanitizeWeights(req.body?.weights || getWeights());
    const candidates = Array.isArray(req.body?.candidates)
      ? (req.body.candidates as ReleaseCandidate[])
      : [];
    res.json({ results: evaluateBatch(candidates, weights) });
  });

  app.get('/api/daemon/status', (_req, res) => {
    res.json({
      config: getDaemonConfig(),
      runtime: getDaemonRuntimeStatus(),
    });
  });

  app.get('/api/daemon', (_req, res) => {
    res.json({
      config: getDaemonConfig(),
      runtime: getDaemonRuntimeStatus(),
    });
  });

  app.put('/api/daemon', (req, res) => {
    const updated = saveDaemonConfig(req.body || {});
    if (updated.demoMode) {
      ensureMockIndexersSynced();
    }
    restartDaemonScheduler();
    res.json({
      config: updated,
      runtime: getDaemonRuntimeStatus(),
    });
  });

  app.post('/api/daemon/scan', async (_req, res) => {
    try {
      const result = await runDaemonScan('manual');
      res.json({
        ...result,
        runtime: getDaemonRuntimeStatus(),
        stats: getDecisionStats(),
        decisions: listDecisionLogs(100),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed running daemon scan',
      });
    }
  });

  app.post('/api/daemon/stop', (_req, res) => {
    const outcome = stopDaemonScan();
    res.json({
      ...outcome,
      runtime: getDaemonRuntimeStatus(),
    });
  });

  app.delete('/api/decisions', (req, res) => {
    const mode = req.query.mode === 'dry_run' ? 'dry_run' : 'all';
    const deleted = clearDecisionLogs(mode);
    res.json({
      ok: true,
      deleted,
      stats: getDecisionStats(),
      decisions: listDecisionLogs(100),
    });
  });

  app.get('/api/instances', (_req, res) => {
    const cfg = getDaemonConfig();
    const real = listInstances().map(maskInstance);
    res.json({
      configDir,
      demoMode: cfg.demoMode,
      instances: real,
      mockInstances: cfg.demoMode ? MOCK_INSTANCES : [],
    });
  });

  app.get('/api/backup', (_req, res) => {
    const snapshot = exportBackupSnapshot();
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="scorecarrd-backup.json"'
    );
    res.json(snapshot);
  });

  app.post('/api/backup/import', (req, res) => {
    try {
      const payload = (req.body || {}) as Partial<ConfigBackupPayload>;
      if (Array.isArray(payload.instances)) {
        for (const inst of payload.instances) {
          if (inst?.baseUrl) validateArrUrl(String(inst.baseUrl));
        }
      }
      const result = importBackupSnapshot(payload);
      restartDaemonScheduler();
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed importing backup',
      });
    }
  });

  app.post('/api/instances/test', async (req, res) => {
    try {
      const { baseUrl, apiKey, instanceId } = req.body || {};
      let resolvedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
      let resolvedUrl = typeof baseUrl === 'string' ? baseUrl.trim() : '';

      if ((!resolvedKey || resolvedKey === '••••••••') && instanceId) {
        const existing = getInstanceById(Number(instanceId));
        if (existing) {
          resolvedKey = existing.apiKey;
          if (!resolvedUrl) resolvedUrl = existing.baseUrl;
        }
      }

      if (!resolvedUrl || !resolvedKey) {
        res.status(400).json({ ok: false, error: 'Base URL and API Key are required' });
        return;
      }

      validateArrUrl(resolvedUrl);
      const status = await testArrConnection(resolvedUrl, resolvedKey);

      if (instanceId && Number(instanceId) > 0) {
        updateInstance(Number(instanceId), {
          lastTestedAt: new Date().toISOString(),
          lastVersion: status.version,
          lastStatus: 'healthy',
        });
      }

      res.json(status);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Connection test failed',
      });
    }
  });

  app.post('/api/instances', async (req, res) => {
    try {
      const { type, name, baseUrl, apiKey, enabled } = req.body || {};
      if (type !== 'radarr' && type !== 'sonarr') {
        res.status(400).json({ error: 'Instance type must be radarr or sonarr' });
        return;
      }
      if (!name || !baseUrl || !apiKey) {
        res.status(400).json({ error: 'Name, Base URL, and API Key are required' });
        return;
      }
      const parsed = validateArrUrl(String(baseUrl));
      const cleanUrl = parsed.toString().replace(/\/+$/, '');

      let lastVersion: string | null = null;
      let lastStatus: string | null = 'untested';
      try {
        const testRes = await testArrConnection(cleanUrl, String(apiKey).trim());
        lastVersion = testRes.version;
        lastStatus = 'healthy';
      } catch {
        lastStatus = 'unreachable';
      }

      const created = createInstance({
        type,
        name: String(name).trim(),
        baseUrl: cleanUrl,
        apiKey: String(apiKey).trim(),
        enabled: enabled !== false,
        lastVersion,
        lastStatus,
      });

      if (lastStatus === 'healthy') {
        try {
          await syncInstanceIndexers(created.id);
        } catch {
          // ignore indexer sync errors on initial add
        }
      }

      res.status(201).json({ instance: maskInstance(created) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create instance',
      });
    }
  });

  app.put('/api/instances/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid instance ID' });
        return;
      }
      const { type, name, baseUrl, apiKey, enabled } = req.body || {};
      let cleanUrl: string | undefined;
      if (baseUrl !== undefined) {
        const parsed = validateArrUrl(String(baseUrl));
        cleanUrl = parsed.toString().replace(/\/+$/, '');
      }
      const updated = updateInstance(id, {
        type: type === 'radarr' || type === 'sonarr' ? type : undefined,
        name: typeof name === 'string' ? name.trim() : undefined,
        baseUrl: cleanUrl,
        apiKey: typeof apiKey === 'string' ? apiKey.trim() : undefined,
        enabled: typeof enabled === 'boolean' ? enabled : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Instance not found' });
        return;
      }
      res.json({ instance: maskInstance(updated) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update instance',
      });
    }
  });

  app.delete('/api/instances/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid instance ID' });
      return;
    }
    const deleted = deleteInstance(id);
    if (!deleted) {
      res.status(404).json({ error: 'Instance not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/indexers', (_req, res) => {
    res.json({ indexers: listAllSyncedIndexers() });
  });

  app.post('/api/indexers/sync', async (_req, res) => {
    try {
      const indexers = await syncAllIndexers();
      res.json({ indexers });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed syncing indexers',
      });
    }
  });

  app.patch('/api/indexers/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid indexer override ID' });
      return;
    }
    const ok = updateIndexerOverride(id, {
      isPrivate:
        typeof req.body?.isPrivate === 'boolean'
          ? req.body.isPrivate
          : undefined,
      defaultFreeleech:
        typeof req.body?.defaultFreeleech === 'boolean'
          ? req.body.defaultFreeleech
          : undefined,
    });
    if (!ok) {
      res.status(404).json({ error: 'Indexer not found' });
      return;
    }
    res.json({ ok: true, indexers: listAllSyncedIndexers() });
  });

  app.get('/api/search/wanted', async (_req, res) => {
    try {
      const items = await listWantedAcrossInstances();
      res.json({ items });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed fetching wanted items',
      });
    }
  });

  app.post('/api/search/evaluate', async (req, res) => {
    try {
      const item = req.body?.item as WantedMediaItem | undefined;
      if (!item || typeof item.externalId !== 'number') {
        res.status(400).json({ error: 'Valid wanted item payload is required' });
        return;
      }
      const evaluation = await evaluateWantedItem(item);
      res.json(evaluation);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed evaluating releases',
      });
    }
  });

  app.post('/api/search/grab', async (req, res) => {
    try {
      const { instanceId, guid, indexerId, context } = req.body || {};
      if (typeof instanceId !== 'number' || !guid) {
        res.status(400).json({ error: 'instanceId and guid are required' });
        return;
      }
      const outcome = await grabReleaseOnInstance(
        instanceId,
        String(guid),
        Number(indexerId || 0),
        context
      );
      res.json(outcome);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed grabbing release',
      });
    }
  });

  app.post('/api/webhook/trigger', async (req, res) => {
    try {
      const result = await triggerWebhookEvaluation(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Webhook processing failed',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[Scorecarrd v${APP_VERSION}] Listening on http://0.0.0.0:${port} (configDir=${configDir})`);
    restartDaemonScheduler();
  });

  const gracefulShutdown = (signalName: string) => {
    console.log(`[Scorecarrd] Received ${signalName}, flushing database and shutting down...`);
    stopDaemonScheduler();
    closeDatabaseCleanly();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[Scorecarrd] Fatal startup error:', err);
  process.exit(1);
});
