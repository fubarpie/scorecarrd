import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, RefreshCw, Search } from 'lucide-react';
import type { EvaluationResult } from '../shared/scoringEngine';
import type { NavTab, WantedMediaItem } from '../types';

interface SearchViewProps {
  demoMode: boolean;
  connectedCount: number;
  onEnableDemoMode: () => Promise<void>;
  onNavigate: (tab: NavTab) => void;
  onDecisionCreated: () => Promise<void>;
}

export function SearchView({
  demoMode,
  connectedCount,
  onEnableDemoMode,
  onNavigate,
  onDecisionCreated,
}: SearchViewProps) {
  const [wantedItems, setWantedItems] = useState<WantedMediaItem[]>([]);
  const [loadingWanted, setLoadingWanted] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<WantedMediaItem | null>(
    null
  );
  const [evaluating, setEvaluating] = useState(false);
  const [results, setResults] = useState<EvaluationResult[]>([]);
  const [remuxSizeGb, setRemuxSizeGb] = useState<number | null>(null);
  const [grabStatus, setGrabStatus] = useState<string | null>(null);
  const [grabbingGuid, setGrabbingGuid] = useState<string | null>(null);

  const loadWanted = async () => {
    setLoadingWanted(true);
    try {
      const res = await fetch('/api/search/wanted');
      const data = await res.json();
      setWantedItems(Array.isArray(data.items) ? data.items : []);
    } finally {
      setLoadingWanted(false);
    }
  };

  useEffect(() => {
    void loadWanted();
  }, [demoMode, connectedCount]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return wantedItems;
    return wantedItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.instanceName.toLowerCase().includes(q)
    );
  }, [wantedItems, query]);

  const handleEvaluate = async (item: WantedMediaItem) => {
    setSelectedItem(item);
    setEvaluating(true);
    setGrabStatus(null);
    try {
      const res = await fetch('/api/search/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item }),
      });
      const data = await res.json();
      setResults(Array.isArray(data.results) ? data.results : []);
      setRemuxSizeGb(
        typeof data.remuxSizeGb === 'number' ? data.remuxSizeGb : null
      );
    } finally {
      setEvaluating(false);
    }
  };

  const handleGrabNow = async (picked: EvaluationResult) => {
    if (!selectedItem) return;
    const guid = picked.candidate.guid || picked.candidate.id;
    setGrabbingGuid(guid);
    setGrabStatus(null);
    try {
      const spaceSavedGb =
        remuxSizeGb !== null
          ? Number(Math.max(0, remuxSizeGb - picked.candidate.sizeGb).toFixed(2))
          : 0;
      const res = await fetch('/api/search/grab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: selectedItem.instanceId,
          guid,
          indexerId: picked.candidate.indexerId || 0,
          context: {
            title: selectedItem.title,
            mediaType: selectedItem.mediaType,
            externalId: String(selectedItem.externalId),
            runtimeMin: picked.candidate.runtimeMin || selectedItem.runtimeMin,
            results,
            picked,
            remuxSizeGb,
            spaceSavedGb,
            isManual: true,
          },
        }),
      });
      const data = await res.json();
      setGrabStatus(data.message || 'Release sent to download client');
      await onDecisionCreated();
    } finally {
      setGrabbingGuid(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Search Filter Bar */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <label htmlFor="wanted-search-input" className="sr-only">
            Filter wanted movies and shows
          </label>
          <input
            id="wanted-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter missing/wanted movies or shows..."
            className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <button
          type="button"
          onClick={loadWanted}
          disabled={loadingWanted}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-800 bg-slate-950 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingWanted ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh Queue
        </button>
      </div>

      {loadingWanted ? (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-8 text-center text-sm text-slate-400">
          Loading Wanted / Missing queues from connected *arr instances...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-8 text-center space-y-4">
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-sm font-semibold text-slate-100">
              No Wanted or Missing items available
            </h2>
            <p className="text-xs text-slate-400">
              Connect a Radarr/Sonarr instance with monitored missing items or turn on Demo Mock *arr Mode to evaluate live candidate tables.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {!demoMode && (
              <button
                type="button"
                onClick={onEnableDemoMode}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors"
              >
                Enable Demo Mock *arr Mode
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              Manage *arr Connections
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Wanted Queue List */}
          <div className="xl:col-span-4 rounded-xl bg-slate-900 border border-slate-800 divide-y divide-slate-800">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                Wanted & Missing ({filteredItems.length})
              </h2>
              <span className="text-xs text-slate-400">
                Select item to score
              </span>
            </div>
            {filteredItems.map((item) => {
              const isSelected = selectedItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`p-4 flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-emerald-500/5' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span className="text-indigo-300 font-medium">
                        {item.instanceName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{item.mediaType}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {item.subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEvaluate(item)}
                    aria-label={`Evaluate releases for ${item.title}`}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    Evaluate Releases
                  </button>
                </div>
              );
            })}
          </div>

          {/* Release Evaluation Table */}
          <div className="xl:col-span-8 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {selectedItem
                    ? `Release Evaluation: ${selectedItem.title}`
                    : 'Candidate Breakdown'}
                </h2>
                <p className="text-xs text-slate-400">
                  {selectedItem
                    ? 'Scorecarrd Utility breakdown compared side-by-side against native *arr Custom Format Score'
                    : 'Choose an item on the left to inspect live /api/v3/release scoring'}
                </p>
              </div>
              {grabStatus && (
                <span className="text-xs font-medium text-emerald-300">
                  {grabStatus}
                </span>
              )}
            </div>

            {!selectedItem ? (
              <div className="p-10 text-center text-sm text-slate-400">
                Click "Evaluate Releases" on any movie or series item to run the v2 Utility Engine.
              </div>
            ) : evaluating ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                Querying indexers via *arr API...
              </div>
            ) : results.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No releases returned by indexers for this item.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <tr>
                      <th className="py-2.5 px-2.5 font-medium">Release</th>
                      <th className="py-2.5 px-2 font-medium text-right">Size</th>
                      <th className="py-2.5 px-2 font-medium text-right">Seeds</th>
                      <th className="py-2.5 px-2 font-medium text-right">CF</th>
                      <th className="py-2.5 px-2 font-medium text-right">Swarm</th>
                      <th className="py-2.5 px-2 font-medium text-right">Trk</th>
                      <th className="py-2.5 px-2 font-medium text-right">SizeSc</th>
                      <th className="py-2.5 px-2 font-medium text-right">Res</th>
                      <th className="py-2.5 px-2 font-medium text-right">Total</th>
                      <th className="py-2.5 px-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {results.map((res, idx) => {
                      const guid = res.candidate.guid || res.candidate.id;
                      const isWinner =
                        idx === 0 && res.eligible && res.meetsGrabThreshold;
                      return (
                        <tr
                          key={guid}
                          className={
                            isWinner
                              ? 'bg-emerald-500/5'
                              : 'hover:bg-slate-800/40'
                          }
                        >
                          <td className="py-3 px-2.5 max-w-[195px]">
                            <div className="font-mono text-slate-100 truncate">
                              {res.candidate.title}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {res.candidate.indexer} ·{' '}
                              {res.candidate.isPrivate ? 'Priv' : 'Pub'}
                              {res.candidate.freeleech ? ' · FL' : ''} ·{' '}
                              {res.breakdown.gbPerHr.toFixed(1)} GB/h
                            </div>
                            {!res.eligible && res.rejectReason && (
                              <div className="text-[11px] text-rose-400 mt-0.5 truncate">
                                {res.rejectReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {res.candidate.sizeGb.toFixed(1)}G
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                            {res.candidate.seeders}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-400">
                            {res.candidate.customFormatScore ?? 0}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                            {res.eligible
                              ? res.breakdown.swarmScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                            {res.eligible
                              ? res.breakdown.trackerScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                            {res.eligible
                              ? res.breakdown.sizeScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-300">
                            {res.eligible
                              ? res.breakdown.resScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums font-bold">
                            {res.eligible ? (
                              <span
                                className={
                                  isWinner
                                    ? 'text-emerald-400'
                                    : 'text-slate-100'
                                }
                              >
                                {res.totalScore.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-rose-400 font-medium">
                                Rej
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={
                                grabbingGuid === guid ||
                                res.candidate.protocol !== 'torrent'
                              }
                              onClick={() => handleGrabNow(res)}
                              aria-label={`Grab release ${res.candidate.title}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-40 transition-colors"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              {grabbingGuid === guid ? 'Grabbing...' : 'Grab Now'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
