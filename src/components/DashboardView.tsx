import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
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
  onEnableDemoAndScan: () => Promise<void>;
  onNavigate: (tab: NavTab) => void;
}

function formatActionLabel(action: DecisionLog['action']): {
  text: string;
  colorClass: string;
} {
  switch (action) {
    case 'dry_run_pick':
      return { text: 'Dry-Run Pick', colorClass: 'text-amber-300' };
    case 'grabbed':
      return { text: 'Auto-Grabbed', colorClass: 'text-emerald-300' };
    case 'manual_grab':
      return { text: 'Manual Grab', colorClass: 'text-indigo-300' };
    default:
      return { text: 'Skipped (Below Floor)', colorClass: 'text-slate-400' };
  }
}

export function DashboardView({
  data,
  scanning,
  scanMessage,
  onUpdateDaemon,
  onRunScan,
  onEnableDemoAndScan,
  onNavigate,
}: DashboardViewProps) {
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const { daemonConfig, runtime, stats, decisions, connectedCount } = data;

  const toggleExpanded = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      {/* Daemon Control Surface */}
      <section
        aria-label="Daemon controls"
        className="rounded-xl bg-slate-900 border border-slate-800 p-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="font-display text-base font-semibold text-slate-100 whitespace-nowrap">
                Background Release Daemon
              </h2>
              <span className="inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap">
                <span
                  className={
                    daemonConfig.enabled ? 'text-emerald-400' : 'text-slate-400'
                  }
                >
                  {daemonConfig.enabled ? 'Running' : 'Paused'}
                </span>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    daemonConfig.dryRun ? 'text-amber-300' : 'text-emerald-300'
                  }
                >
                  {daemonConfig.dryRun
                    ? 'Dry-Run Safety Enabled'
                    : 'Live Grab Active'}
                </span>
              </span>
            </div>
            <p className="text-sm text-slate-400">
              {scanMessage ||
                runtime.lastScanMessage ||
                'Polls Radarr & Sonarr Wanted/Missing queues and ranks torrent candidates with the v2 Utility Engine.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Running / Paused Toggle */}
            <button
              type="button"
              onClick={() => onUpdateDaemon({ enabled: !daemonConfig.enabled })}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                daemonConfig.enabled
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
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

            {/* Dry-Run Safety Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={daemonConfig.dryRun}
              onClick={() => onUpdateDaemon({ dryRun: !daemonConfig.dryRun })}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                daemonConfig.dryRun
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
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

            {/* Poll Interval */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="poll-interval-select"
                className="text-xs text-slate-400 whitespace-nowrap"
              >
                Poll
              </label>
              <select
                id="poll-interval-select"
                value={daemonConfig.pollIntervalMin}
                onChange={(e) =>
                  onUpdateDaemon({ pollIntervalMin: Number(e.target.value) })
                }
                className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                <option value={15}>15m</option>
                <option value={30}>30m</option>
                <option value={60}>60m</option>
                <option value={120}>120m</option>
              </select>
            </div>

            {/* Cutoff Unmet Toggle */}
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none px-2 py-1.5 rounded-lg border border-slate-800 bg-slate-950">
              <input
                type="checkbox"
                checked={daemonConfig.includeCutoffUnmet}
                onChange={(e) =>
                  onUpdateDaemon({ includeCutoffUnmet: e.target.checked })
                }
                className="accent-emerald-500 rounded"
              />
              <span className="whitespace-nowrap">Include Cutoff Unmet</span>
            </label>

            {/* Run Scan Now */}
            <button
              type="button"
              onClick={onRunScan}
              disabled={scanning || runtime.isScanning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  scanning || runtime.isScanning ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              {scanning || runtime.isScanning ? 'Scanning...' : 'Run Scan Now'}
            </button>
          </div>
        </div>
      </section>

      {/* Summary KPI Grid */}
      <section
        aria-label="Summary metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Connected *arr Instances</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-slate-100">
            {connectedCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {daemonConfig.demoMode
              ? 'Demo Mock *arr Mode active'
              : connectedCount > 0
                ? 'Live Radarr / Sonarr endpoints'
                : 'No live instances yet'}
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Evaluated Releases</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-slate-100">
            {stats.totalEvaluated}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Candidates scored across all scans
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Grabs / Dry-Run Picks</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-emerald-400">
            {stats.totalPicks}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Passed gates & minGrabScore floor
          </div>
        </div>

        <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">
            Space Saved vs. Highest-CF Remux
          </div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-indigo-400">
            {stats.totalSpaceSavedGb.toFixed(1)} GB
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Storage reclaimed from bloated grabs
          </div>
        </div>
      </section>

      {/* Recent Decision Feed */}
      <section
        aria-label="Recent decision feed"
        className="rounded-xl bg-slate-900 border border-slate-800"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Recent Decision Feed
            </h2>
            <p className="text-xs text-slate-400">
              Audit why each winning torrent outperformed higher-CF or larger alternatives
            </p>
          </div>
          {decisions.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-400">
              Latest {decisions.length} decisions
            </span>
          )}
        </div>

        {decisions.length === 0 ? (
          <div className="p-8 text-center space-y-4">
            <div className="space-y-1 max-w-lg mx-auto">
              <h3 className="text-sm font-semibold text-slate-200">
                No release evaluations logged yet
              </h3>
              <p className="text-sm text-slate-400">
                Connect a local Radarr or Sonarr instance, or enable Demo Mock *arr Mode to run an immediate Dry-Run scan with realistic releases.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onEnableDemoAndScan}
                disabled={scanning}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
              >
                Enable Demo *arr Mode & Run Dry-Run Scan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                Configure *arr Connections
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {decisions.map((decision) => {
              const isExpanded = Boolean(expandedIds[decision.id]);
              const winnerEval = decision.candidates[0];
              const actionMeta = formatActionLabel(decision.action);

              return (
                <div key={decision.id} className="p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${actionMeta.colorClass}`}>
                          {actionMeta.text}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-300 font-medium">
                          {decision.instanceName}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {decision.runtimeMin}m normalized
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-400">
                          {new Date(decision.createdAt).toLocaleTimeString()}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-100 truncate">
                        {decision.title}
                      </h3>

                      {decision.winnerTitle ? (
                        <p className="text-xs font-mono text-slate-300 truncate">
                          Winner: {decision.winnerTitle}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400">
                          No candidate cleared the eligibility gates and minimum score floor.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0">
                      {winnerEval && decision.winnerScore !== null && (
                        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                          <div>
                            <div className="text-[11px] text-slate-400">Swarm</div>
                            <div className="text-slate-200">
                              {winnerEval.breakdown.swarmScore.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Trk</div>
                            <div className="text-slate-200">
                              {winnerEval.breakdown.trackerScore.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Size</div>
                            <div className="text-slate-200">
                              {winnerEval.breakdown.sizeScore.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Res</div>
                            <div className="text-slate-200">
                              {winnerEval.breakdown.resScore.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Total</div>
                            <div className="text-emerald-400 font-bold">
                              {decision.winnerScore.toFixed(1)}
                            </div>
                          </div>
                          {decision.spaceSavedGb > 0 && (
                            <div>
                              <div className="text-[11px] text-slate-400">Saved</div>
                              <div className="text-indigo-400 font-semibold">
                                -{decision.spaceSavedGb.toFixed(1)} GB
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={`Toggle runner-up comparison for ${decision.title}`}
                        onClick={() => toggleExpanded(decision.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {decision.evaluatedCount} candidates
                      </button>
                    </div>
                  </div>

                  {isExpanded && decision.candidates.length > 0 && (
                    <div className="mt-4 overflow-x-auto border border-slate-800 rounded-lg bg-slate-950">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 text-slate-400">
                          <tr>
                            <th className="py-2.5 px-3 font-medium">Release</th>
                            <th className="py-2.5 px-3 font-medium">Indexer</th>
                            <th className="py-2.5 px-3 font-medium text-right">Size</th>
                            <th className="py-2.5 px-3 font-medium text-right">GB/hr</th>
                            <th className="py-2.5 px-3 font-medium text-right">Seeds</th>
                            <th className="py-2.5 px-3 font-medium text-right">CF</th>
                            <th className="py-2.5 px-3 font-medium text-right">Swarm</th>
                            <th className="py-2.5 px-3 font-medium text-right">Trk</th>
                            <th className="py-2.5 px-3 font-medium text-right">SizeSc</th>
                            <th className="py-2.5 px-3 font-medium text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {decision.candidates.map((res, idx) => (
                            <tr
                              key={res.candidate.id || idx}
                              className={
                                idx === 0 && res.eligible
                                  ? 'bg-emerald-500/5'
                                  : 'hover:bg-slate-900/60'
                              }
                            >
                              <td className="py-2 px-3 max-w-xs">
                                <div className="font-mono text-slate-200 truncate">
                                  {res.candidate.title}
                                </div>
                                {!res.eligible && res.rejectReason && (
                                  <div className="text-[11px] text-rose-400">
                                    {res.rejectReason}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap text-slate-300">
                                {res.candidate.indexer}
                                {res.candidate.isPrivate ? ' · Priv' : ' · Pub'}
                                {res.candidate.freeleech ? ' · FL' : ''}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.candidate.sizeGb.toFixed(1)}G
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.breakdown.gbPerHr.toFixed(2)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.candidate.seeders}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                                {res.candidate.customFormatScore ?? 0}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.eligible ? res.breakdown.swarmScore.toFixed(1) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.eligible ? res.breakdown.trackerScore.toFixed(1) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                                {res.eligible ? res.breakdown.sizeScore.toFixed(1) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                {res.eligible ? (
                                  <span
                                    className={
                                      idx === 0 ? 'text-emerald-400' : 'text-slate-200'
                                    }
                                  >
                                    {res.totalScore.toFixed(1)}
                                  </span>
                                ) : (
                                  <span className="text-rose-400">Rejected</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
