import { Fragment, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  DaemonConfig,
  DashboardPayload,
  DecisionLog,
  NavTab,
} from '../types';

interface DashboardViewProps {
  data: DashboardPayload;
  scanning: boolean;
  scanMessage: string | null;
  onUpdateDaemon: (patch: Partial<DaemonConfig>) => Promise<void>;
  onRunScan: () => Promise<void>;
  onStopScan: () => Promise<void>;
  onClearDecisions: (mode: 'all' | 'dry_run') => Promise<void>;
  onEnableDemoAndScan: () => Promise<void>;
  onNavigate: (tab: NavTab) => void;
}

function formatActionLabel(action: DecisionLog['action']): {
  text: string;
  colorClass: string;
} {
  switch (action) {
    case 'dry_run_pick':
      return { text: 'DRY-RUN PICK', colorClass: 'text-[#ffc230]' };
    case 'grabbed':
      return { text: 'GRABBED', colorClass: 'text-[#27c24c]' };
    case 'manual_grab':
      return { text: 'MANUAL GRAB', colorClass: 'text-[#35c5f4]' };
    case 'error':
      return { text: 'ERROR', colorClass: 'text-[#f05050]' };
    default:
      return { text: 'SKIPPED', colorClass: 'text-[#8e8e8e]' };
  }
}

export function DashboardView({
  data,
  scanning,
  scanMessage,
  onUpdateDaemon,
  onRunScan,
  onStopScan,
  onClearDecisions,
  onEnableDemoAndScan,
  onNavigate,
}: DashboardViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const { daemonConfig, runtime, stats, decisions, connectedCount } = data;
  const isActiveScan = scanning || runtime.isScanning;

  useEffect(() => {
    if (!isActiveScan || !runtime.scanStartedAt) {
      setElapsedSec(0);
      return;
    }
    const startMs = new Date(runtime.scanStartedAt).getTime();
    const update = () => {
      setElapsedSec(Math.max(0, (Date.now() - startMs) / 1000));
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [isActiveScan, runtime.scanStartedAt]);

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const progressPct =
    runtime.totalItems > 0
      ? Math.min(100, Math.round((runtime.processedItems / runtime.totalItems) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Servarr Action Toolbar */}
      <section
        aria-label="Daemon controls"
        className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0] whitespace-nowrap">
              Background Daemon
            </h2>
            <span className="text-[#4a4a4a]" aria-hidden="true">
              |
            </span>
            <span
              className={`font-mono text-xs font-medium whitespace-nowrap ${
                daemonConfig.enabled ? 'text-[#27c24c]' : 'text-[#8e8e8e]'
              }`}
            >
              {daemonConfig.enabled ? 'ACTIVE' : 'PAUSED'}
            </span>
            <span className="text-[#4a4a4a]" aria-hidden="true">
              |
            </span>
            <span
              className={`font-mono text-xs font-medium whitespace-nowrap ${
                daemonConfig.dryRun ? 'text-[#ffc230]' : 'text-[#27c24c]'
              }`}
            >
              {daemonConfig.dryRun ? 'DRY-RUN SAFE' : 'LIVE GRAB'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateDaemon({ enabled: !daemonConfig.enabled })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                daemonConfig.enabled
                  ? 'bg-[#1b1b1b] border-[#3a3a3a] text-[#e0e0e0] hover:bg-[#2c2c2c]'
                  : 'bg-[#1e2d22] border-[#27c24c]/50 text-[#27c24c] hover:bg-[#243829]'
              }`}
            >
              {daemonConfig.enabled ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause Daemon
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume Daemon
                </>
              )}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={daemonConfig.dryRun}
              onClick={() => onUpdateDaemon({ dryRun: !daemonConfig.dryRun })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                daemonConfig.dryRun
                  ? 'bg-[#2a2417] border-[#ffc230]/45 text-[#ffc230] hover:bg-[#352d1c]'
                  : 'bg-[#1b2b20] border-[#27c24c]/45 text-[#27c24c] hover:bg-[#213527]'
              }`}
            >
              {daemonConfig.dryRun ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Dry-Run: ON
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Live Grab: ON
                </>
              )}
            </button>

            {isActiveScan ? (
              <button
                type="button"
                onClick={onStopScan}
                disabled={runtime.cancelRequested}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-semibold bg-[#f05050] text-white hover:bg-[#ff6666] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                {runtime.cancelRequested ? 'Stopping...' : 'Stop Scan'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRunScan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-semibold bg-[#27c24c] text-[#111111] hover:bg-[#34d45a] transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Scan Queues
              </button>
            )}
          </div>
        </div>

        {/* Seedbox Pacing & Schedule Strip */}
        <div className="px-4 py-2 bg-[#202020] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#191919] border border-[#3a3a3a] rounded-[3px] px-2.5 py-1">
              <label
                htmlFor="poll-interval-select"
                className="text-[11px] text-[#9a9a9a] whitespace-nowrap"
              >
                Poll
              </label>
              <select
                id="poll-interval-select"
                value={daemonConfig.pollIntervalMin}
                onChange={(e) =>
                  onUpdateDaemon({ pollIntervalMin: Number(e.target.value) })
                }
                className="bg-transparent text-xs font-mono text-[#e6e6e6] focus:outline-none"
              >
                <option value={15} className="bg-[#1e1e1e]">
                  15m
                </option>
                <option value={30} className="bg-[#1e1e1e]">
                  30m
                </option>
                <option value={60} className="bg-[#1e1e1e]">
                  60m
                </option>
                <option value={120} className="bg-[#1e1e1e]">
                  120m
                </option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-[#191919] border border-[#3a3a3a] rounded-[3px] px-2.5 py-1">
              <label
                htmlFor="max-grabs-select"
                className="text-[11px] text-[#9a9a9a] whitespace-nowrap"
              >
                Max Grabs
              </label>
              <select
                id="max-grabs-select"
                value={daemonConfig.maxGrabsPerScan}
                onChange={(e) =>
                  onUpdateDaemon({ maxGrabsPerScan: Number(e.target.value) })
                }
                className="bg-transparent text-xs font-mono text-[#e6e6e6] focus:outline-none"
              >
                <option value={5} className="bg-[#1e1e1e]">
                  5/scan
                </option>
                <option value={10} className="bg-[#1e1e1e]">
                  10/scan
                </option>
                <option value={20} className="bg-[#1e1e1e]">
                  20/scan
                </option>
                <option value={50} className="bg-[#1e1e1e]">
                  50/scan
                </option>
                <option value={0} className="bg-[#1e1e1e]">
                  No cap
                </option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-[#191919] border border-[#3a3a3a] rounded-[3px] px-2.5 py-1">
              <label
                htmlFor="queue-cap-select"
                className="text-[11px] text-[#9a9a9a] whitespace-nowrap"
              >
                Queue Cap
              </label>
              <select
                id="queue-cap-select"
                value={daemonConfig.maxActiveDownloads}
                onChange={(e) =>
                  onUpdateDaemon({ maxActiveDownloads: Number(e.target.value) })
                }
                className="bg-transparent text-xs font-mono text-[#e6e6e6] focus:outline-none"
              >
                <option value={4} className="bg-[#1e1e1e]">
                  4 active
                </option>
                <option value={8} className="bg-[#1e1e1e]">
                  8 active
                </option>
                <option value={12} className="bg-[#1e1e1e]">
                  12 active
                </option>
                <option value={20} className="bg-[#1e1e1e]">
                  20 active
                </option>
                <option value={0} className="bg-[#1e1e1e]">
                  No cap
                </option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 bg-[#191919] border border-[#3a3a3a] rounded-[3px] px-2.5 py-1">
              <label
                htmlFor="grab-delay-select"
                className="text-[11px] text-[#9a9a9a] whitespace-nowrap"
              >
                Delay
              </label>
              <select
                id="grab-delay-select"
                value={daemonConfig.grabDelaySec}
                onChange={(e) =>
                  onUpdateDaemon({ grabDelaySec: Number(e.target.value) })
                }
                className="bg-transparent text-xs font-mono text-[#e6e6e6] focus:outline-none"
              >
                <option value={0} className="bg-[#1e1e1e]">
                  0s
                </option>
                <option value={3} className="bg-[#1e1e1e]">
                  3s
                </option>
                <option value={5} className="bg-[#1e1e1e]">
                  5s
                </option>
                <option value={10} className="bg-[#1e1e1e]">
                  10s
                </option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#d4d4d4] cursor-pointer select-none px-2.5 py-1 rounded-[3px] border border-[#3a3a3a] bg-[#191919]">
              <input
                type="checkbox"
                checked={daemonConfig.includeCutoffUnmet}
                onChange={(e) =>
                  onUpdateDaemon({ includeCutoffUnmet: e.target.checked })
                }
                className="accent-[#35c5f4]"
              />
              <span className="whitespace-nowrap">Cutoff Unmet</span>
            </label>
          </div>

          <span className="text-[11px] text-[#8a8a8a]">
            Round-robins Radarr & Sonarr · skips items already in queue
          </span>
        </div>

        {/* Live Active Scan Progress Panel */}
        {isActiveScan ? (
          <div
            role="status"
            aria-live="polite"
            className="px-4 py-3 border-t border-[#323232] bg-[#181c1e] space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin text-[#35c5f4] shrink-0"
                  aria-hidden="true"
                />
                <span className="font-medium text-[#f0f0f0] truncate">
                  {runtime.currentStage || 'Starting queue scan...'}
                </span>
                {runtime.currentItemTitle && (
                  <span className="font-mono text-[#35c5f4] truncate">
                    {runtime.currentItemTitle}
                  </span>
                )}
              </div>
              <div className="font-mono tabular-nums text-[11px] text-[#cccccc] whitespace-nowrap shrink-0">
                {runtime.totalItems > 0
                  ? `${runtime.processedItems}/${runtime.totalItems} (${progressPct}%)`
                  : 'Fetching queues'}
                {' · '}
                {elapsedSec.toFixed(1)}s
              </div>
            </div>

            <div className="h-1.5 w-full bg-[#2a2a2a] rounded-[1px] overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  runtime.cancelRequested
                    ? 'bg-[#f05050]'
                    : runtime.totalItems === 0
                      ? 'bg-[#35c5f4] animate-pulse'
                      : 'bg-[#35c5f4]'
                }`}
                style={{
                  width: runtime.totalItems > 0 ? `${Math.max(4, progressPct)}%` : '28%',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#9a9a9a]">
              <span>
                Mode:{' '}
                <span className={runtime.scanMode === 'live' ? 'text-[#27c24c]' : 'text-[#ffc230]'}>
                  {runtime.scanMode === 'live' ? 'LIVE GRAB' : 'DRY-RUN'}
                </span>
              </span>
              <span>
                Picked/Grabbed: {runtime.grabbedCount}
                {runtime.maxGrabsLimit !== null ? `/${runtime.maxGrabsLimit}` : ''}
              </span>
              {runtime.activeQueueCount !== null && (
                <span>
                  *arr Queue: {runtime.activeQueueCount}
                  {daemonConfig.maxActiveDownloads > 0
                    ? `/${daemonConfig.maxActiveDownloads}`
                    : ''}
                </span>
              )}
              <span>Skipped: {runtime.skippedCount}</span>
              {runtime.skippedAlreadyQueued > 0 && (
                <span>Already Queued: {runtime.skippedAlreadyQueued}</span>
              )}
              <span className={runtime.errorCount > 0 ? 'text-[#f05050]' : ''}>
                Errors: {runtime.errorCount}
              </span>
            </div>
          </div>
        ) : (
          <div className="px-4 py-2 border-t border-[#323232] bg-[#191919] text-xs text-[#9e9e9e] flex flex-wrap items-center justify-between gap-2">
            <span>
              {scanMessage ||
                runtime.lastScanMessage ||
                'Polls Radarr & Sonarr Wanted/Missing queues and ranks verified torrent candidates via the Utility Engine.'}
            </span>
            {runtime.lastScanAt && (
              <span className="font-mono text-[11px] text-[#7c7c7c] whitespace-nowrap">
                Last scan: {new Date(runtime.lastScanAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Edge-to-Edge Tabular Telemetry Strip */}
      <section
        aria-label="Summary metrics"
        className="grid grid-cols-2 xl:grid-cols-4 border border-[#323232] bg-[#1c1c1c] divide-y sm:divide-y-0 sm:divide-x divide-[#323232] rounded-[3px]"
      >
        <div className="px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-[#8e8e8e]">
            Connected *arr
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#f0f0f0]">
            {connectedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#7c7c7c]">
            {daemonConfig.demoMode
              ? 'Demo Mock *arr active'
              : connectedCount > 0
                ? 'Live endpoints enabled'
                : 'No live instances'}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-[#8e8e8e]">
            Evaluated Releases
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#f0f0f0]">
            {stats.totalEvaluated}
          </div>
          <div className="mt-0.5 text-[11px] text-[#7c7c7c]">
            Total candidates scored
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-[#8e8e8e]">
            Grabs / Dry-Run Picks
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#27c24c]">
            {stats.totalPicks}
          </div>
          <div className="mt-0.5 text-[11px] text-[#7c7c7c]">
            Cleared Identity & utility floor
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] uppercase tracking-wider text-[#8e8e8e]">
            Space Saved vs. CF Remux
          </div>
          <div className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#35c5f4]">
            {stats.totalSpaceSavedGb.toFixed(1)} GB
          </div>
          <div className="mt-0.5 text-[11px] text-[#7c7c7c]">
            Avoided waterfall bloat
          </div>
        </div>
      </section>

      {/* Authentic *arr Decision Data Table */}
      <section
        aria-label="Recent decision feed"
        className="rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-sm font-semibold text-[#f0f0f0]">
              Release Decision Log
            </h2>
            <span className="text-xs text-[#9a9a9a] hidden sm:inline">
              Expand any row to audit candidate utility math and Identity Gate blocks
            </span>
          </div>
          {decisions.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-mono tabular-nums text-[#9a9a9a] mr-1">
                {decisions.length} records
              </span>
              {decisions.some((d) => d.action === 'dry_run_pick') && (
                <button
                  type="button"
                  onClick={() => onClearDecisions('dry_run')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border border-[#3d3d3d] bg-[#1a1a1a] text-[11px] text-[#ffc230] hover:bg-[#2c2c2c] whitespace-nowrap"
                >
                  Clear Dry-Run
                </button>
              )}
              <button
                type="button"
                onClick={() => onClearDecisions('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] border border-[#3d3d3d] bg-[#1a1a1a] text-[11px] text-[#cccccc] hover:bg-[#2c2c2c] whitespace-nowrap"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                Clear Log
              </button>
            </div>
          )}
        </div>

        {decisions.length === 0 ? (
          <div className="p-8 text-center space-y-3 bg-[#1c1c1c]">
            <div className="space-y-1 max-w-lg mx-auto">
              <h3 className="text-sm font-semibold text-[#e6e6e6]">
                No release evaluations logged yet
              </h3>
              <p className="text-xs text-[#9a9a9a]">
                Connect a Radarr or Sonarr instance in Settings, or run a Dry-Run scan with Demo Mock *arr Mode.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onEnableDemoAndScan}
                disabled={isActiveScan}
                className="px-3.5 py-1.5 rounded-[3px] text-xs font-semibold bg-[#35c5f4] text-[#111111] hover:bg-[#5cd0f7] transition-colors whitespace-nowrap"
              >
                Enable Demo *arr Mode & Run Dry-Run Scan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="px-3.5 py-1.5 rounded-[3px] text-xs font-medium bg-[#2a2a2a] border border-[#3d3d3d] text-[#e6e6e6] hover:bg-[#343434] transition-colors whitespace-nowrap"
              >
                Configure *arr Settings
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#1b1b1b] border-b border-[#323232] text-[#9a9a9a]">
                <tr>
                  <th className="py-2.5 px-3 font-medium w-8" />
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Media</th>
                  <th className="py-2.5 px-3 font-medium">Instance</th>
                  <th className="py-2.5 px-3 font-medium">Selected Release</th>
                  <th className="py-2.5 px-3 font-medium text-right">Size</th>
                  <th className="py-2.5 px-3 font-medium text-right">Score</th>
                  <th className="py-2.5 px-3 font-medium text-right">Saved</th>
                  <th className="py-2.5 px-3 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2c2c2c]">
                {decisions.map((decision) => {
                  const isExpanded = Boolean(expandedIds[decision.id]);
                  const actionMeta = formatActionLabel(decision.action);
                  const isMovie = decision.mediaType === 'movie';

                  return (
                    <Fragment key={decision.id}>
                      <tr className="hover:bg-[#262626] transition-colors">
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Toggle candidate matrix for ${decision.title}`}
                            onClick={() => toggleExpanded(decision.id)}
                            disabled={decision.candidates.length === 0}
                            className="p-1 rounded-[2px] text-[#9a9a9a] hover:text-[#ffffff] hover:bg-[#323232] disabled:opacity-30"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-mono text-[11px] font-semibold ${actionMeta.colorClass}`}
                          >
                            {actionMeta.text}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[210px]">
                          <div className="font-semibold text-[#f0f0f0] truncate">
                            {decision.title}
                          </div>
                          <div className="font-mono text-[11px] text-[#888888]">
                            {decision.runtimeMin}m · {decision.evaluatedCount} checked
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-mono text-[11px] ${
                              isMovie ? 'text-[#ffc230]' : 'text-[#35c5f4]'
                            }`}
                          >
                            {decision.instanceName}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[300px]">
                          {decision.winnerTitle ? (
                            <div className="font-mono text-[11px] text-[#d8d8d8] truncate">
                              {decision.winnerTitle}
                            </div>
                          ) : decision.errorMessage ? (
                            <span
                              className={`text-[11px] whitespace-normal break-words ${
                                decision.action === 'error'
                                  ? 'text-[#f05050]'
                                  : 'text-[#9a9a9a]'
                              }`}
                            >
                              {decision.errorMessage}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#888888]">
                              No candidate cleared gates & min score
                            </span>
                          )}
                          {decision.winnerIndexer && (
                            <div className="text-[11px] text-[#888888]">
                              {decision.winnerIndexer}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#cccccc] whitespace-nowrap">
                          {decision.winnerSizeGb !== null
                            ? `${decision.winnerSizeGb.toFixed(1)} GB`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                          {decision.winnerScore !== null ? (
                            <span className="text-[#27c24c]">
                              {decision.winnerScore.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-[#7c7c7c]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {decision.spaceSavedGb > 0 ? (
                            <span className="text-[#35c5f4]">
                              -{decision.spaceSavedGb.toFixed(1)} GB
                            </span>
                          ) : (
                            <span className="text-[#666666]">0.0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-[#888888] whitespace-nowrap">
                          {new Date(decision.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>

                      {isExpanded && decision.candidates.length > 0 && (
                        <tr className="bg-[#161616]">
                          <td colSpan={9} className="p-3 border-t border-[#2c2c2c]">
                            <div className="overflow-x-auto border border-[#2f2f2f] rounded-[2px] bg-[#1a1a1a]">
                              <table className="w-full text-left text-[11px]">
                                <thead className="bg-[#232323] border-b border-[#2f2f2f] text-[#9a9a9a]">
                                  <tr>
                                    <th className="py-2 px-2.5 font-medium">Release Title</th>
                                    <th className="py-2 px-2.5 font-medium">Indexer</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Size</th>
                                    <th className="py-2 px-2.5 font-medium text-right">GB/hr</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Seeds</th>
                                    <th className="py-2 px-2.5 font-medium text-right">CF</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Swarm</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Trk</th>
                                    <th className="py-2 px-2.5 font-medium text-right">SizeSc</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Res</th>
                                    <th className="py-2 px-2.5 font-medium text-right">Total</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#262626]">
                                  {decision.candidates.map((res, idx) => (
                                    <tr
                                      key={res.candidate.id || idx}
                                      className={
                                        idx === 0 && res.eligible
                                          ? 'bg-[#1c2b20]/60'
                                          : 'hover:bg-[#222222]'
                                      }
                                    >
                                      <td className="py-1.5 px-2.5 max-w-[300px]">
                                        <div className="font-mono text-[#e0e0e0] truncate">
                                          {res.candidate.title}
                                        </div>
                                        {!res.eligible && res.rejectReason && (
                                          <div className="text-[11px] text-[#f05050]">
                                            {res.rejectReason}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-1.5 px-2.5 whitespace-nowrap text-[#b8b8b8]">
                                        {res.candidate.indexer}
                                        {res.candidate.isPrivate ? ' · Priv' : ' · Pub'}
                                        {res.candidate.freeleech ? ' · FL' : ''}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.candidate.sizeGb.toFixed(1)}G
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.breakdown.gbPerHr.toFixed(2)}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.candidate.seeders}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#9a9a9a]">
                                        {res.candidate.customFormatScore ?? 0}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.eligible ? res.breakdown.swarmScore.toFixed(1) : '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.eligible ? res.breakdown.trackerScore.toFixed(1) : '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.eligible ? res.breakdown.sizeScore.toFixed(1) : '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[#cccccc]">
                                        {res.eligible ? res.breakdown.resScore.toFixed(1) : '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold">
                                        {res.eligible ? (
                                          <span
                                            className={
                                              idx === 0 ? 'text-[#27c24c]' : 'text-[#e0e0e0]'
                                            }
                                          >
                                            {res.totalScore.toFixed(1)}
                                          </span>
                                        ) : (
                                          <span className="text-[#f05050]">Rejected</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
