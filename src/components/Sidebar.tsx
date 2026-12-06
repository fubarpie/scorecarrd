import {
  Activity,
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
  { id: 'dashboard', label: 'Activity', icon: Activity },
  { id: 'tuner', label: 'Utility Profiles', icon: SlidersHorizontal },
  { id: 'search', label: 'Interactive Search', icon: Search },
  { id: 'connections', label: 'Settings', icon: Link2 },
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
    <div className="flex h-full flex-col justify-between bg-[#1e1e1e] border-r border-[#323232] w-[220px] shrink-0">
      <div>
        <div className="flex items-center justify-between px-4 h-14 border-b border-[#323232] bg-[#222222]">
          <div className="flex items-center gap-2.5">
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2"
                y="2"
                width="16"
                height="16"
                rx="2"
                stroke="#35c5f4"
                strokeWidth="1.75"
              />
              <path
                d="M5.5 13.5L9 9.5L11.5 11.5L14.5 6.5"
                stroke="#27c24c"
                strokeWidth="1.75"
                strokeLinecap="square"
              />
            </svg>
            <span className="font-display text-[15px] font-semibold tracking-tight text-[#e6e6e6] whitespace-nowrap">
              Scorecarrd
            </span>
            <span className="font-mono text-[10px] text-[#888888] uppercase">
              v2
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-[3px] p-1 text-[#a0a0a0] hover:bg-[#2b2b2b] hover:text-[#e6e6e6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="py-2" aria-label="Main navigation">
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
                className={`w-full flex items-center justify-between gap-2 px-4 h-10 text-[13px] font-medium transition-colors whitespace-nowrap border-l-[3px] ${
                  active
                    ? 'bg-[#282828] text-[#35c5f4] border-[#35c5f4]'
                    : 'text-[#cccccc] hover:bg-[#252525] hover:text-[#ffffff] border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#35c5f4]' : 'text-[#8e8e8e]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'tuner' && unsavedWeights && (
                  <span className="font-mono text-[10px] uppercase text-[#ffc230] shrink-0">
                    Mod
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-4 py-3 border-t border-[#323232] bg-[#191919] space-y-2 text-[12px]">
        <div className="flex items-center justify-between text-[#8e8e8e]">
          <span>Daemon</span>
          <span
            className={`font-mono font-medium ${
              daemonConfig.enabled ? 'text-[#27c24c]' : 'text-[#8e8e8e]'
            }`}
          >
            {daemonConfig.enabled ? 'ACTIVE' : 'PAUSED'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#8e8e8e]">
          <span>Grab Mode</span>
          <span
            className={`font-mono font-medium ${
              daemonConfig.dryRun ? 'text-[#ffc230]' : 'text-[#27c24c]'
            }`}
          >
            {daemonConfig.dryRun ? 'DRY-RUN' : 'LIVE'}
          </span>
        </div>
        <div className="flex items-center justify-between text-[#8e8e8e]">
          <span>Instances</span>
          <span className="font-mono tabular-nums text-[#d4d4d4]">
            {connectedCount}
            {daemonConfig.demoMode ? ' · DEMO' : ''}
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
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
