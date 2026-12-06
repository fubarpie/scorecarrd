import { useCallback, useEffect, useState } from 'react';
import { Menu, RefreshCw } from 'lucide-react';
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

const TAB_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard & Daemon Control',
    subtitle: 'Monitor background release selection, dry-run safety, and storage savings.',
  },
  tuner: {
    title: 'Utility Tuner & Sandbox Arena',
    subtitle: 'Shape swarm saturation and bitrate curves with live mathematical scoring.',
  },
  search: {
    title: 'Interactive *arr Search',
    subtitle: 'Inspect candidate breakdowns alongside native Custom Format scores and grab directly.',
  },
  connections: {
    title: 'Connections & Indexers',
    subtitle: 'Configure Radarr/Sonarr instances, Private/Public tracker tiers, and webhooks.',
  },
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
  const currentHeader = TAB_TITLES[activeTab];

  const daemonConfig = dashboard?.daemonConfig ?? {
    enabled: true,
    dryRun: true,
    pollIntervalMin: 30,
    includeCutoffUnmet: false,
    demoMode: false,
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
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
        {/* Top Bar Contract */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-100 truncate">
                {currentHeader.title}
              </h1>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap">
            <span>Scorecarrd v2 Utility Engine</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                daemonConfig.dryRun ? 'text-amber-300' : 'text-emerald-300'
              }
            >
              {daemonConfig.dryRun ? 'Dry-Run Safe' : 'Live Grab'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRunScan}
              disabled={scanning || !dashboard}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {scanning ? 'Scanning...' : 'Run Scan Now'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-5 text-sm text-rose-200 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchAllState()}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 hover:bg-slate-800"
              >
                Retry
              </button>
            </div>
          ) : !dashboard ? (
            <div className="rounded-xl bg-slate-900 border border-slate-800 p-10 text-center text-sm text-slate-400">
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
