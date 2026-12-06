import { useCallback, useEffect, useState } from 'react';
import { Menu, RefreshCw, Square } from 'lucide-react';
import {
  DEFAULT_WEIGHTS,
  type UtilityWeights,
} from './shared/scoringEngine';
import { ConnectionsView } from './components/ConnectionsView';
import { DashboardView } from './components/DashboardView';
import { SearchView } from './components/SearchView';
import { Sidebar } from './components/Sidebar';
import { TunerView } from './components/TunerView';
import type { DaemonConfig, DashboardPayload, NavTab } from './types';

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Activity & Release Queue',
  tuner: 'Utility Profiles & Sandbox',
  search: 'Interactive Search',
  connections: 'Settings · Connections & Indexers',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [savedWeights, setSavedWeights] =
    useState<UtilityWeights>(DEFAULT_WEIGHTS);
  const [draftWeights, setDraftWeights] =
    useState<UtilityWeights>(DEFAULT_WEIGHTS);
  const [savingWeights, setSavingWeights] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchAllState = useCallback(async () => {
    try {
      const [dashRes, weightsRes] = await Promise.all([
        fetch('/api/dashboard'),
        fetch('/api/weights'),
      ]);
      if (!dashRes.ok || !weightsRes.ok) {
        throw new Error('Failed loading Scorecarrd backend state');
      }
      const dashData = (await dashRes.json()) as DashboardPayload;
      const weightsData = (await weightsRes.json()) as {
        weights: UtilityWeights;
      };
      setDashboard(dashData);
      setSavedWeights(weightsData.weights);
      setDraftWeights((prev) =>
        JSON.stringify(prev) === JSON.stringify(DEFAULT_WEIGHTS)
          ? weightsData.weights
          : prev
      );
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to reach Scorecarrd API'
      );
    }
  }, []);

  useEffect(() => {
    void fetchAllState();
  }, [fetchAllState]);

  const isActiveScan = scanning || Boolean(dashboard?.runtime.isScanning);

  // Live poll lightweight /api/daemon/status every 750ms while scanning; only reload full dashboard when items finish
  useEffect(() => {
    if (!isActiveScan) return;
    let lastProcessed = -1;
    const id = setInterval(async () => {
      try {
        const res = await fetch('/api/daemon/status');
        if (!res.ok) return;
        const data = (await res.json()) as {
          config: DaemonConfig;
          runtime: DashboardPayload['runtime'];
        };
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                daemonConfig: data.config,
                runtime: data.runtime,
              }
            : prev
        );
        if (
          data.runtime.processedItems !== lastProcessed ||
          !data.runtime.isScanning
        ) {
          lastProcessed = data.runtime.processedItems;
          if (data.runtime.processedItems > 0 || !data.runtime.isScanning) {
            void fetchAllState();
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 750);
    return () => clearInterval(id);
  }, [isActiveScan, fetchAllState]);

  const handleUpdateDaemon = async (patch: Partial<DaemonConfig>) => {
    const res = await fetch('/api/daemon', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await fetchAllState();
    }
  };

  const handleRunScan = async () => {
    setScanning(true);
    setScanMessage(null);
    try {
      const res = await fetch('/api/daemon/scan', { method: 'POST' });
      const data = await res.json();
      if (data.message) {
        setScanMessage(data.message);
      }
      await fetchAllState();
    } finally {
      setScanning(false);
    }
  };

  const handleStopScan = async () => {
    try {
      const res = await fetch('/api/daemon/stop', { method: 'POST' });
      const data = await res.json();
      if (data.message) {
        setScanMessage(data.message);
      }
      await fetchAllState();
    } catch {
      // ignore transient network errors during abort
    }
  };

  const handleClearDecisions = async (mode: 'all' | 'dry_run') => {
    const res = await fetch(`/api/decisions?mode=${mode}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await fetchAllState();
    }
  };

  const handleEnableDemoAndScan = async () => {
    setScanning(true);
    setScanMessage(null);
    try {
      await fetch('/api/daemon', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demoMode: true }),
      });
      const scanRes = await fetch('/api/daemon/scan', { method: 'POST' });
      const scanData = await scanRes.json();
      if (scanData.message) setScanMessage(scanData.message);
      await fetchAllState();
    } finally {
      setScanning(false);
    }
  };

  const handleSaveWeights = async (weights: UtilityWeights) => {
    setSavingWeights(true);
    try {
      const res = await fetch('/api/weights', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(weights),
      });
      if (res.ok) {
        const data = (await res.json()) as { weights: UtilityWeights };
        setSavedWeights(data.weights);
        setDraftWeights(data.weights);
      }
    } finally {
      setSavingWeights(false);
    }
  };

  const unsavedWeights =
    JSON.stringify(savedWeights) !== JSON.stringify(draftWeights);

  const daemonConfig = dashboard?.daemonConfig ?? {
    enabled: true,
    dryRun: true,
    pollIntervalMin: 30,
    includeCutoffUnmet: false,
    demoMode: false,
    maxGrabsPerScan: 10,
    maxActiveDownloads: 8,
    grabDelaySec: 3,
  };

  return (
    <div className="min-h-screen bg-[#171717] text-[#e6e6e6] flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        daemonConfig={daemonConfig}
        connectedCount={dashboard?.connectedCount ?? 0}
        unsavedWeights={unsavedWeights}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Flat Servarr Top Toolbar */}
        <header className="h-14 px-4 sm:px-6 border-b border-[#323232] bg-[#262626] flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-[3px] text-[#cccccc] hover:bg-[#323232]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-[15px] font-semibold text-[#f0f0f0] truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs text-[#a0a0a0] whitespace-nowrap">
            <span>Utility Engine</span>
            <span className="text-[#4a4a4a]" aria-hidden="true">
              |
            </span>
            <span
              className={`font-mono ${
                daemonConfig.dryRun ? 'text-[#ffc230]' : 'text-[#27c24c]'
              }`}
            >
              {daemonConfig.dryRun ? 'Dry-Run Safe' : 'Live Grab'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isActiveScan ? (
              <button
                type="button"
                onClick={handleStopScan}
                disabled={Boolean(dashboard?.runtime.cancelRequested)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-semibold bg-[#f05050] text-white hover:bg-[#ff6666] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                {dashboard?.runtime.cancelRequested ? 'Stopping...' : 'Stop Scan'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunScan}
                disabled={!dashboard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-semibold bg-[#35c5f4] text-[#111111] hover:bg-[#5cd0f7] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Run Scan Now
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-5 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div className="rounded-[3px] bg-[#2a1a1a] border border-[#703030] px-4 py-3 text-xs text-[#f4b0b0] flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchAllState()}
                className="px-3 py-1.5 rounded-[3px] bg-[#262626] border border-[#3d3d3d] text-xs text-[#e6e6e6] hover:bg-[#323232]"
              >
                Retry
              </button>
            </div>
          ) : !dashboard ? (
            <div className="rounded-[3px] bg-[#202020] border border-[#323232] p-8 text-center text-xs text-[#a0a0a0]">
              Initializing Scorecarrd SQLite store and Utility Engine...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  data={dashboard}
                  scanning={scanning}
                  scanMessage={scanMessage}
                  onUpdateDaemon={handleUpdateDaemon}
                  onRunScan={handleRunScan}
                  onStopScan={handleStopScan}
                  onClearDecisions={handleClearDecisions}
                  onEnableDemoAndScan={handleEnableDemoAndScan}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'tuner' && (
                <TunerView
                  savedWeights={savedWeights}
                  draftWeights={draftWeights}
                  onChangeDraft={setDraftWeights}
                  onSaveWeights={handleSaveWeights}
                  saving={savingWeights}
                />
              )}

              {activeTab === 'search' && (
                <SearchView
                  demoMode={dashboard.daemonConfig.demoMode}
                  connectedCount={dashboard.connectedCount}
                  onEnableDemoMode={() =>
                    handleUpdateDaemon({ demoMode: true })
                  }
                  onNavigate={setActiveTab}
                  onDecisionCreated={fetchAllState}
                />
              )}

              {activeTab === 'connections' && (
                <ConnectionsView
                  demoMode={dashboard.daemonConfig.demoMode}
                  configDir={dashboard.configDir}
                  onToggleDemoMode={(next) =>
                    handleUpdateDaemon({ demoMode: next })
                  }
                  onInstancesChanged={fetchAllState}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
