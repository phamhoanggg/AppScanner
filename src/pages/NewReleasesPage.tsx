import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Star } from 'lucide-react';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency } from '../lib/format';
import { countUniqueApps } from '../../scripts/segments';
import { GameIcon } from '../components/GameIcon';
import { ShowMore } from '../components/ShowMore';

const PAGE_SIZE = 60;

export function NewReleasesPage() {
  const { filteredGames, setSelectedGame, loading } = useData();
  const [maxDays, setMaxDays] = useState<number>(60);
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'velocity' | 'downloads' | 'revenue' | 'newest' | 'score'>('velocity');

  const [visible, setVisible] = useState(PAGE_SIZE);

  const genres = useMemo(() => {
    const set = new Set(filteredGames.map((g) => g.genre).filter(Boolean));
    return Array.from(set).sort();
  }, [filteredGames]);

  const rows = useMemo(() => {
    return filteredGames
      .filter((g) => {
        const inTopNew = g.chartRanks.topNewFree !== undefined;
        if (!inTopNew && (g.metrics.daysSinceRelease === null || g.metrics.daysSinceRelease > maxDays)) {
          return false;
        }
        if (genreFilter !== 'all' && g.genre !== genreFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'velocity') return b.metrics.ratingVelocity - a.metrics.ratingVelocity;
        if (sortBy === 'downloads') return b.metrics.estDailyDownloads - a.metrics.estDailyDownloads;
        if (sortBy === 'revenue') return b.metrics.estDailyRevenue - a.metrics.estDailyRevenue;
        if (sortBy === 'score') return b.score - a.score;
        return (a.metrics.daysSinceRelease ?? 9999) - (b.metrics.daysSinceRelease ?? 9999);
      });
  }, [filteredGames, maxDays, genreFilter, sortBy]);

  useEffect(() => setVisible(PAGE_SIZE), [rows]);

  if (loading) return <div className="py-20 text-center text-slate-400">Đang tải...</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-emerald-400" /> Game Mới Ra Mắt
        </h1>
        <div className="text-xs px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 self-start">
          {countUniqueApps(rows)} games (&le; {maxDays}d)
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-[#111827] border border-slate-800/80">
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
          {[14, 30, 60, 90, 180].map((d) => (
            <button
              key={d}
              onClick={() => setMaxDays(d)}
              aria-pressed={maxDays === d}
              className={`px-2.5 py-1 rounded-lg font-medium transition ${
                maxDays === d ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              &le; {d} ngày
            </button>
          ))}
        </div>

        <select
          value={genreFilter}
          aria-label="Lọc thể loại"
          onChange={(e) => setGenreFilter(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200"
        >
          <option value="all">Tất cả thể loại</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          aria-label="Sắp xếp"
          onChange={(e) => setSortBy(e.target.value as any)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 ml-auto"
        >
          <option value="velocity">Sắp xếp: Tốc độ Rating/ngày</option>
          <option value="downloads">Sắp xếp: Est. Lượt tải/ngày</option>
          <option value="revenue">Sắp xếp: Est. Doanh thu/ngày</option>
          <option value="newest">Sắp xếp: Mới phát hành nhất</option>
          <option value="score">Sắp xếp: Điểm Rating</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800/80 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-900/50">
            <tr>
              <th className="px-4 py-3">Game</th>
              <th className="px-4 py-3">Phát hành</th>
              <th className="px-4 py-3">Thể loại</th>
              <th className="px-4 py-3 text-right">Rating</th>
              <th className="px-4 py-3 text-right">Velocity</th>
              <th className="px-4 py-3 text-right">Est. Tải/ngày</th>
              <th className="px-4 py-3 text-right">Est. Doanh thu/ngày</th>
              <th className="px-4 py-3 text-center">Kiếm tiền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.slice(0, visible).map((g) => (
              <tr
                key={g.id}
                onClick={() => setSelectedGame(g)}
                className="hover:bg-slate-800/50 cursor-pointer transition"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <GameIcon src={g.icon} size={40} />
                    <div className="min-w-0">
                      <button className="block text-left font-semibold text-white truncate max-w-[240px]">{g.title}</button>
                      <div className="text-xs text-slate-400 truncate max-w-[240px]">
                        {g.developer} •{' '}
                        <span className="uppercase text-cyan-400">{g.platform}</span>/{g.country.toUpperCase()}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="text-slate-200 font-mono text-xs">{g.released ?? '—'}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {g.metrics.daysSinceRelease !== null && (
                      <span className="text-[11px] text-emerald-400">{g.metrics.daysSinceRelease}d</span>
                    )}
                    {g.chartRanks.topNewFree !== undefined && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-semibold">
                        New #{g.chartRanks.topNewFree}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="text-xs px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">{g.genre}</span>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {g.score > 0 ? g.score.toFixed(1) : '—'}
                  </span>
                  <div className="text-[11px] text-slate-500">{formatCompact(g.ratings)}</div>
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs text-cyan-300">
                  +{g.metrics.ratingVelocity}/d
                </td>
                <td className="px-4 py-3 text-right font-semibold text-white">
                  {formatCompact(g.metrics.estDailyDownloads)}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-emerald-300">
                  {formatCurrency(g.metrics.estDailyRevenue)}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {g.free ? (g.offersIAP ? 'Free+IAP' : 'Free+Ads') : `$${g.price}`}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-slate-400 text-sm">
                  Không có game nào trong khoảng {maxDays} ngày gần đây. Thử mở rộng lên 90 hoặc 180 ngày!
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ShowMore
        shown={visible}
        total={rows.length}
        onMore={() => setVisible((n) => n + PAGE_SIZE)}
      />
    </div>
  );
}
