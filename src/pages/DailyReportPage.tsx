import {
  ArrowUpRight,
  Calendar,
  Compass,
  DollarSign,
  Flame,
  Gamepad2,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency, quadrantMeta } from '../lib/format';
import type { EnrichedGame } from '../../scripts/types';

function GameMiniRow({ game, onClick }: { game: EnrichedGame; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800/80 transition text-left"
    >
      {game.icon ? (
        <img src={game.icon} alt={game.title} className="w-10 h-10 rounded-xl object-cover shrink-0" />
      ) : (
        <div className="w-10 h-10 rounded-xl bg-slate-800 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-white truncate">{game.title}</div>
        <div className="text-[11px] text-slate-400 truncate">
          {game.genre} • {game.platform.toUpperCase()} • {game.country.toUpperCase()}
          {game.metrics.daysSinceRelease !== null && ` • ${game.metrics.daysSinceRelease}d`}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="text-xs font-bold text-cyan-300">{formatCompact(game.metrics.estDailyDownloads)}/d</div>
        <div className="text-[11px] text-emerald-400">{formatCurrency(game.metrics.estDailyRevenue)}/d</div>
      </div>
    </button>
  );
}

export function DailyReportPage() {
  const {
    loading,
    error,
    currentReport,
    reportIndex,
    selectedReportDate,
    setSelectedReportDate,
    gameById,
    filteredGames,
    niches,
    setSelectedGame,
  } = useData();

  if (loading) {
    return <div className="py-20 text-center text-slate-400">Đang tải dữ liệu báo cáo thị trường...</div>;
  }

  if (error || !currentReport) {
    return (
      <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 max-w-2xl mx-auto mt-10">
        <h2 className="font-bold text-lg mb-2">Chưa tải được Daily Report</h2>
        <p className="text-sm opacity-90">
          {error || 'Chưa có file báo cáo ngày. Hãy chạy `npm run crawl:quick` để khởi tạo dữ liệu.'}
        </p>
      </div>
    );
  }

  const resolveGames = (ids: string[]) =>
    ids
      .map((id) => gameById.get(id))
      .filter((g): g is EnrichedGame => Boolean(g));

  const newBreakouts =
    resolveGames(currentReport.topNewBreakouts).length > 0
      ? resolveGames(currentReport.topNewBreakouts).slice(0, 5)
      : [...filteredGames]
          .filter((g) => g.metrics.isNewRelease)
          .sort((a, b) => b.metrics.ratingVelocity - a.metrics.ratingVelocity)
          .slice(0, 5);

  const momentumMovers = resolveGames(currentReport.topMomentumMovers).slice(0, 5);
  const spotlightNiches = currentReport.spotlightNicheIds
    .map((id) => niches.find((n) => n.id === id))
    .filter((n): n is NonNullable<typeof n> => Boolean(n))
    .slice(0, 4);

  const { kpis, aiInsight } = currentReport;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white tracking-tight">Báo Cáo Ngày</h1>

        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-cyan-400" />
          <select
            value={selectedReportDate}
            onChange={(e) => setSelectedReportDate(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
          >
            {reportIndex.map((item) => (
              <option key={item.date} value={item.date}>
                {item.date} ({item.totalGamesTracked})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Games theo dõi</span>
            <Gamepad2 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1.5">{kpis.totalGamesTracked}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {kpis.androidGames} Android • {kpis.iosGames} iOS
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Game mới (&le; 30d)</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-300 mt-1.5">{kpis.newReleases30d}</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Est. Tải / Doanh thu ngày</span>
            <DollarSign className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-1.5 flex items-baseline gap-2">
            <span>{formatCompact(kpis.totalEstDailyDownloads)}</span>
            <span className="text-sm font-semibold text-emerald-400">
              {formatCurrency(kpis.totalEstDailyRevenue)}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Ngách Blue Ocean</span>
            <Compass className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-cyan-300 mt-1.5">{kpis.blueOceanNicheCount}</div>
        </div>
      </div>

      {/* Executive Summary & AI Brief */}
      <section className="p-4 rounded-2xl bg-gradient-to-br from-[#111827] via-[#111827] to-cyan-950/30 border border-cyan-500/25 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" /> Tóm tắt nhanh
          </h2>
          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            {aiInsight.provider === 'rule_based' ? 'Auto' : aiInsight.provider}
          </span>
        </div>

        <p className="text-xs text-slate-200 leading-relaxed">{aiInsight.executiveSummary}</p>

        {aiInsight.trendingHighlights.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
            {aiInsight.trendingHighlights.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        )}

        {aiInsight.nicheOpportunities.length > 0 && (
          <div className="grid md:grid-cols-3 gap-2.5 pt-1">
            {aiInsight.nicheOpportunities.map((opp, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-950/70 border border-emerald-500/20 space-y-1.5"
              >
                <div className="font-semibold text-xs text-emerald-300 flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" /> {opp.nicheName}
                </div>
                <div className="text-[11px] text-slate-300 leading-relaxed">{opp.gameConceptIdea}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Two-Column Spotlights */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Top New Breakouts */}
        <section className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" /> Top Game Mới Bứt Phá
            </h2>
            <Link to="/new-releases" className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
              Xem tất cả <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="space-y-2">
            {newBreakouts.length > 0 ? (
              newBreakouts.map((g) => (
                <GameMiniRow key={g.id} game={g} onClick={() => setSelectedGame(g)} />
              ))
            ) : (
              <div className="text-xs text-slate-400 py-6 text-center">
                Chưa có game phát hành &le; 45 ngày trong tập lọc hiện tại.
              </div>
            )}
          </div>
        </section>

        {/* Top Momentum Movers */}
        <section className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" /> Top Game Tăng Tốc Mạnh Nhất
            </h2>
            <Link to="/trending" className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
              Xem BXH <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="space-y-2">
            {momentumMovers.map((g) => (
              <GameMiniRow key={g.id} game={g} onClick={() => setSelectedGame(g)} />
            ))}
          </div>
        </section>
      </div>

      {/* Spotlight Niches */}
      <section className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-white flex items-center gap-2">
            <Compass className="w-4 h-4 text-cyan-400" /> Spotlight Ngách Ít Cạnh Tranh
          </h2>
          <Link to="/niches" className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
            Mở Ma trận 2x2 <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {spotlightNiches.map((niche) => {
            const q = quadrantMeta(niche.quadrant);
            return (
              <Link
                key={niche.id}
                to="/niches"
                className="p-4 rounded-xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 transition space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${q.badgeClass}`}>
                    {q.shortLabel}
                  </span>
                  <span className="text-lg font-bold text-emerald-300">{niche.opportunityScore}</span>
                </div>
                <div className="font-semibold text-sm text-white line-clamp-1">{niche.name}</div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-400">
                  <div>Demand: <span className="text-slate-200">{niche.demandScore}</span></div>
                  <div>Comp: <span className="text-slate-200">{niche.competitionScore}</span></div>
                  <div>Indie: <span className="text-slate-200">{niche.indieRatio}%</span></div>
                  <div>New: <span className="text-slate-200">{niche.newcomerRate}%</span></div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
