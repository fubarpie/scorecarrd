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
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded-[3px] bg-[#202020] border border-[#323232] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="h-3.5 w-3.5 text-[#888888] absolute left-2.5 top-1/2 -translate-y-1/2"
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
            placeholder="Filter missing or cutoff-unmet items..."
            className="w-full rounded-[2px] bg-[#151515] border border-[#3a3a3a] pl-8 pr-3 py-1.5 text-xs text-[#f0f0f0] placeholder:text-[#777777] focus:outline-none focus:border-[#35c5f4]"
          />
        </div>

        <button
          type="button"
          onClick={loadWanted}
          disabled={loadingWanted}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#262626] text-xs font-medium text-[#e0e0e0] hover:bg-[#323232] transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingWanted ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh Queue
        </button>
      </div>

      {loadingWanted ? (
        <div className="rounded-[3px] bg-[#202020] border border-[#323232] p-8 text-center text-xs text-[#9a9a9a]">
          Loading Wanted / Missing queues from connected *arr instances...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-[3px] bg-[#202020] border border-[#323232] p-8 text-center space-y-3">
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-sm font-semibold text-[#f0f0f0]">
              No Wanted or Missing items available
            </h2>
            <p className="text-xs text-[#9a9a9a]">
              Connect a Radarr/Sonarr instance with monitored missing items or turn on Demo Mock *arr Mode to evaluate release tables.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {!demoMode && (
              <button
                type="button"
                onClick={onEnableDemoMode}
                className="px-3.5 py-1.5 rounded-[3px] text-xs font-semibold bg-[#35c5f4] text-[#111111] hover:bg-[#5cd0f7] transition-colors"
              >
                Enable Demo Mock *arr Mode
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="px-3.5 py-1.5 rounded-[3px] text-xs font-medium bg-[#2a2a2a] border border-[#3d3d3d] text-[#e0e0e0] hover:bg-[#343434] transition-colors"
            >
              Manage *arr Connections
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Wanted Queue Panel */}
          <div className="xl:col-span-4 rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#d4d4d4]">
                Wanted Queue ({filteredItems.length})
              </h2>
              <span className="text-[11px] text-[#8a8a8a]">
                Select item to score
              </span>
            </div>
            <div className="divide-y divide-[#2c2c2c]">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                const isRadarr = item.instanceType === 'radarr';
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#1a282e]' : 'hover:bg-[#252525]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-mono flex items-center gap-1.5">
                        <span
                          className={
                            isRadarr ? 'text-[#ffc230]' : 'text-[#35c5f4]'
                          }
                        >
                          {item.instanceType.toUpperCase()}
                        </span>
                        <span className="text-[#555555]">·</span>
                        <span className="text-[#9a9a9a] truncate">
                          {item.instanceName}
                        </span>
                      </div>
                      <div className="text-[13px] font-semibold text-[#f0f0f0] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#8a8a8a] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleEvaluate(item)}
                      aria-label={`Evaluate releases for ${item.title}`}
                      className={`px-2.5 py-1.5 rounded-[3px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-[#35c5f4] text-[#111111]'
                          : 'bg-[#2a2a2a] border border-[#3d3d3d] text-[#e0e0e0] hover:bg-[#353535]'
                      }`}
                    >
                      Evaluate Releases
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Release Table */}
          <div className="xl:col-span-8 rounded-[3px] bg-[#202020] border border-[#323232] overflow-hidden">
            <div className="px-4 py-2.5 bg-[#262626] border-b border-[#323232] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#f0f0f0]">
                  {selectedItem
                    ? `Interactive Search: ${selectedItem.title}`
                    : 'Candidate Release Table'}
                </h2>
                <p className="text-[11px] text-[#9a9a9a]">
                  {selectedItem
                    ? 'Identity-verified releases scored side-by-side against native *arr Custom Format Score'
                    : 'Choose an item on the left to inspect live /api/v3/release scoring'}
                </p>
              </div>
              {grabStatus && (
                <span className="text-xs font-mono font-medium text-[#27c24c]">
                  {grabStatus}
                </span>
              )}
            </div>

            {!selectedItem ? (
              <div className="p-10 text-center text-xs text-[#9a9a9a]">
                Click "Evaluate Releases" on any movie or series item to run the Identity Gate and v2 Utility Engine.
              </div>
            ) : evaluating ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-[#cccccc]">
                <Loader2 className="h-4 w-4 animate-spin text-[#35c5f4]" />
                Querying indexers via *arr API...
              </div>
            ) : results.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#9a9a9a]">
                No releases returned by indexers for this item.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#1b1b1b] border-b border-[#323232] text-[#9a9a9a]">
                    <tr>
                      <th className="py-2 px-2.5 font-medium">Release</th>
                      <th className="py-2 px-2 font-medium text-right">Size</th>
                      <th className="py-2 px-2 font-medium text-right">Seeds</th>
                      <th className="py-2 px-2 font-medium text-right">CF</th>
                      <th className="py-2 px-2 font-medium text-right">Swarm</th>
                      <th className="py-2 px-2 font-medium text-right">Trk</th>
                      <th className="py-2 px-2 font-medium text-right">SizeSc</th>
                      <th className="py-2 px-2 font-medium text-right">Res</th>
                      <th className="py-2 px-2 font-medium text-right">Total</th>
                      <th className="py-2 px-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2b2b2b]">
                    {results.map((res, idx) => {
                      const guid = res.candidate.guid || res.candidate.id;
                      const isWinner =
                        idx === 0 && res.eligible && res.meetsGrabThreshold;
                      return (
                        <tr
                          key={guid}
                          className={
                            isWinner
                              ? 'bg-[#1a2b20]/65'
                              : 'hover:bg-[#262626]'
                          }
                        >
                          <td className="py-2.5 px-2.5 max-w-[205px]">
                            <div className="font-mono text-[#f0f0f0] truncate">
                              {res.candidate.title}
                            </div>
                            <div className="text-[11px] text-[#9a9a9a] mt-0.5 truncate">
                              {res.candidate.indexer} ·{' '}
                              {res.candidate.isPrivate ? 'Priv' : 'Pub'}
                              {res.candidate.freeleech ? ' · FL' : ''} ·{' '}
                              {res.breakdown.gbPerHr.toFixed(1)} GB/h
                            </div>
                            {!res.eligible && res.rejectReason && (
                              <div className="text-[11px] text-[#f05050] mt-0.5 whitespace-normal break-words leading-snug">
                                {res.rejectReason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc] whitespace-nowrap">
                            {res.candidate.sizeGb.toFixed(1)}G
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc]">
                            {res.candidate.seeders}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#9a9a9a]">
                            {res.candidate.customFormatScore ?? 0}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc]">
                            {res.eligible
                              ? res.breakdown.swarmScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc]">
                            {res.eligible
                              ? res.breakdown.trackerScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc]">
                            {res.eligible
                              ? res.breakdown.sizeScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#cccccc]">
                            {res.eligible
                              ? res.breakdown.resScore.toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold">
                            {res.eligible ? (
                              <span
                                className={
                                  isWinner
                                    ? 'text-[#27c24c]'
                                    : 'text-[#f0f0f0]'
                                }
                              >
                                {res.totalScore.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-[#f05050] font-medium">
                                Rej
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={
                                grabbingGuid === guid ||
                                res.candidate.protocol !== 'torrent' ||
                                !res.eligible
                              }
                              onClick={() => handleGrabNow(res)}
                              aria-label={`Grab release ${res.candidate.title}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-semibold bg-[#1b2930] border border-[#35c5f4]/50 text-[#35c5f4] hover:bg-[#22353f] disabled:opacity-35 transition-colors"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              {grabbingGuid === guid ? 'Grabbing...' : 'Grab'}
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
