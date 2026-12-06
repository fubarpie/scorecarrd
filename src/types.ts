import type { EvaluationResult } from './shared/scoringEngine';

export type NavTab = 'dashboard' | 'tuner' | 'search' | 'connections';

export type ArrType = 'radarr' | 'sonarr';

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

export interface IndexerOverride {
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

export interface DaemonRuntimeStatus {
  isScanning: boolean;
  cancelRequested: boolean;
  scanStartedAt: string | null;
  scanMode: 'dry_run' | 'live' | null;
  currentStage: string | null;
  currentInstance: string | null;
  currentItemTitle: string | null;
  processedItems: number;
  totalItems: number;
  grabbedCount: number;
  skippedCount: number;
  skippedAlreadyQueued: number;
  errorCount: number;
  activeQueueCount: number | null;
  maxGrabsLimit: number | null;
  lastScanAt: string | null;
  lastScanDurationMs: number | null;
  lastScanMessage: string | null;
  nextScanAt: string | null;
}

export interface DecisionLog {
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

export interface DashboardPayload {
  version: string;
  configDir: string;
  daemonConfig: DaemonConfig;
  runtime: DaemonRuntimeStatus;
  connectedCount: number;
  instances: MaskedArrInstance[];
  stats: {
    totalEvaluated: number;
    totalPicks: number;
    totalSpaceSavedGb: number;
  };
  decisions: DecisionLog[];
}

export interface WantedMediaItem {
  id: string;
  instanceId: number;
  instanceName: string;
  instanceType: ArrType;
  mediaType: 'movie' | 'episode' | 'season';
  externalId: number;
  seriesId?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeCount?: number;
  matchTitle: string;
  title: string;
  subtitle: string;
  year: number;
  runtimeMin: number;
  monitored: boolean;
  hasFile: boolean;
  cutoffUnmet: boolean;
}
