import React, { lazy, Suspense } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Compass,
  FileBarChart2,
  Flame,
  Gamepad2,
  Radio,
  ScanSearch,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { useData } from '../context/DataContext';

const GameDetailDrawer = lazy(() =>
  import('./GameDetailDrawer').then((m) => ({ default: m.GameDetailDrawer }))
);

const NAV_ITEMS = [
  { to: '/', label: 'Báo cáo ngày', icon: FileBarChart2 },
  { to: '/new-releases', label: 'Game mới', icon: Sparkles },
  { to: '/trending', label: 'Xu hướng', icon: Flame },
  { to: '/niches', label: 'Tìm ngách', icon: Compass },
  { to: '/trends', label: 'Radar MXH', icon: Radio },
  { to: '/visual-search', label: 'Tìm qua ảnh', icon: ScanSearch },
  { to: '/explorer', label: 'Tra cứu', icon: Search },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    dataset,
    error,
    platformFilter,
    setPlatformFilter,
    countryFilter,
    setCountryFilter,
    availableCountries,
    watchlistGames,
    reportIndex,
    selectedGame,
  } = useData();

  return (
    <div className="min-h-screen flex bg-[#0B0F19] text-slate-100">
      {/* Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:sticky lg:top-0 lg:h-screen overflow-y-auto border-r border-slate-800/80 bg-[#0F1524] shrink-0">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800/80">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center text-slate-950 shadow-lg shadow-cyan-500/20">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight text-white">AppScanner</div>
            <div className="text-[11px] text-cyan-400 font-medium">Mobile Game Radar</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-sm font-medium flex-1 truncate">{label}</span>
              {to === '/explorer' && watchlistGames.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-semibold">
                  {watchlistGames.length}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/80 text-xs text-slate-400 flex items-center justify-between">
          <span className="text-emerald-400 font-mono">{dataset?.date ?? reportIndex[0]?.date ?? '—'}</span>
          <span className="text-slate-200 font-semibold">{dataset?.uniqueGames ?? reportIndex[0]?.totalGamesTracked ?? 0} games</span>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 px-4 lg:px-6 py-2.5 lg:py-0 lg:h-16 border-b border-slate-800/80 bg-[#0B0F19]/90 backdrop-blur flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Mobile nav pills (full-width scrollable row) */}
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-0.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 ${
                    isActive ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:bg-slate-800'
                  }`
                }
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </NavLink>
            ))}
          </div>

          <div className="hidden lg:block" />

          {/* Global Filters */}
          <div className="flex items-center justify-between lg:justify-end gap-2 shrink-0">
            <div className="flex items-center rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs">
              {(['all', 'android', 'ios'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPlatformFilter(p)}
                  aria-pressed={platformFilter === p}
                  className={`px-2.5 py-1 rounded-md font-medium transition ${
                    platformFilter === p
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p === 'all' ? 'All OS' : p === 'android' ? 'Android' : 'iOS'}
                </button>
              ))}
            </div>

            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              aria-label="Lọc quốc gia"
            >
              <option value="all">Tất cả thị trường</option>
              {availableCountries.map((c) => (
                <option key={c} value={c}>
                  {c.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {error && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
              {error}
            </div>
          )}
          {children}
        </main>
      </div>

      {selectedGame && (
        <Suspense fallback={null}>
          <GameDetailDrawer />
        </Suspense>
      )}
    </div>
  );
}
