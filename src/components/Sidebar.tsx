import {
  Activity,
  Gauge,
  Link2,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { DaemonConfig, NavTab } from '../types';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  daemonConfig: DaemonConfig;
  connectedCount: number;
  unsavedWeights: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'tuner', label: 'Utility Tuner', icon: SlidersHorizontal },
  { id: 'search', label: 'Interactive Search', icon: Search },
  { id: 'connections', label: 'Connections & Indexers', icon: Link2 },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  daemonConfig,
  connectedCount,
  unsavedWeights,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-slate-900 border-r border-slate-800 w-64 shrink-0">
      <div>
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Gauge className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              Scorecarrd
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'tuner' && unsavedWeights && (
                  <span className="text-[11px] font-mono text-amber-400 shrink-0">
                    Unsaved
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-800 space-y-2.5 text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>Daemon</span>
          <span
            className={`font-medium ${
              daemonConfig.enabled ? 'text-emerald-400' : 'text-slate-400'
            }`}
          >
            {daemonConfig.enabled ? 'Running' : 'Paused'}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Grab Mode</span>
          <span
            className={`font-medium ${
              daemonConfig.dryRun ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {daemonConfig.dryRun ? 'Dry-Run Safe' : 'Live Grab'}
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Active *arr</span>
          <span className="font-mono tabular-nums text-slate-200">
            {connectedCount}
            {daemonConfig.demoMode ? ' (Demo)' : ''}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
