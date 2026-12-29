import { useEffect, useMemo, useState } from 'react';
import { Bookmark, Download, GitCompare, Search } from 'lucide-react';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency } from '../lib/format';
import { normalizeText } from '../lib/text';
import { GameIcon } from '../components/GameIcon';
import { ShowMore } from '../components/ShowMore';
import type { EnrichedGame } from '../../scripts/types';

const PAGE_SIZE = 80;

export function ExplorerPage() {
  const { filteredGames, watchlistGames, toggleWatchlistGame, setSelectedGame, loading } = useData();
  const [query, setQuery] = useState('');
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [visible, setVisible] = useState(PAGE_SIZE);

  const searchText = useMemo(
    () =>
      new Map(
        filteredGames.map((g) => [
          g.id,
          normalizeText([g.title, g.developer, g.genre, ...g.matchedNiches].join('\n')),
        ])
      ),
    [filteredGames]
  );

  const results = useMemo(() => {
    const q = normalizeText(query.trim());
    return filteredGames
      .filter((g) => {
        if (onlyWatchlist && !watchlistGames.includes(g.id)) return false;
        if (!q) return true;
        return searchText.get(g.id)?.includes(q) ?? false;
      })
      .sort((a, b) => b.metrics.momentumScore - a.metrics.momentumScore);
  }, [filteredGames, searchText, query, onlyWatchlist, watchlistGames]);

  useEffect(() => setVisible(PAGE_SIZE), [filteredGames, query, onlyWatchlist]);

  const compareGames = useMemo(
    () =>
      compareIds
        .map((id) => filteredGames.find((g) => g.id === id))
        .filter((g): g is EnrichedGame => Boolean(g)),
    [compareIds, filteredGames]
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const exportCsv = () => {
    const headers = [
      'Title',
      'Platform',
      'Country',
      'Developer',
      'Genre',
      'Released',
      'Score',
      'Ratings',
      'Momentum',
      'EstDailyDownloads',
      'EstDailyRevenueUSD',
      'URL',
    ];
    const lines = [
      headers.join(','),
      ...results.map((g) =>
        [
          `"${g.title.replace(/"/g, '""')}"`,
          g.platform,
          g.country,
          `"${g.developer.replace(/"/g, '""')}"`,
          `"${g.genre}"`,
          g.released ?? '',
          g.score,
          g.ratings,
          g.metrics.momentumScore,
          g.metrics.estDailyDownloads,
          g.metrics.estDailyRevenue,
          g.url,
        ].join(',')
      ),
    ];
    // The BOM makes Excel read the file as UTF-8; without it Vietnamese titles are garbled.
    const blob = new Blob(['\uFEFF', lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `appscanner-games-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="py-20 text-center text-slate-400">Đang tải...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Search className="w-5 h-5 text-cyan-400" /> Tra Cứu & Watchlist
        </h1>

        <button
          onClick={exportCsv}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white self-start"
        >
          <Download className="w-4 h-4" /> CSV ({results.length} dòng)
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Tìm game"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên game, studio, thể loại hoặc từ khóa ngách..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#111827] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <button
          onClick={() => setOnlyWatchlist((v) => !v)}
          aria-pressed={onlyWatchlist}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition ${
            onlyWatchlist
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
              : 'bg-[#111827] text-slate-300 border-slate-800 hover:border-slate-700'
          }`}
        >
          <Bookmark className="w-4 h-4" /> Watchlist ({watchlistGames.length})
        </button>
      </div>

      {/* Side-by-side comparison */}
      {compareGames.length > 0 && (
        <div className="p-4 rounded-2xl bg-cyan-500/5 border border-cyan-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-cyan-200 flex items-center gap-2">
              <GitCompare className="w-4 h-4" /> So sánh trực tiếp ({compareGames.length}/3)
            </div>
            <button
              onClick={() => setCompareIds([])}
              className="text-xs text-slate-400 hover:text-white"
            >
              Xóa so sánh
            </button>
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            {compareGames.map((g) => (
              <div key={g.id} className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <GameIcon src={g.icon} size={36} />
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{g.title}</div>
                    <div className="text-slate-400 truncate">{g.developer}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1 text-slate-300">
                  <div>Est. Tải/d: <strong className="text-cyan-300">{formatCompact(g.metrics.estDailyDownloads)}</strong></div>
                  <div>Est. Rev/d: <strong className="text-emerald-300">{formatCurrency(g.metrics.estDailyRevenue)}</strong></div>
                  <div>Rating: <strong>{g.score}★</strong></div>
                  <div>Momentum: <strong>{g.metrics.momentumScore}/100</strong></div>
                  <div>Phát hành: <strong>{g.released ?? '—'}</strong></div>
                  <div>Velocity: <strong>+{g.metrics.ratingVelocity}/d</strong></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results Table */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800/80 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-900/50">
            <tr>
              <th className="px-4 py-3">Game</th>
              <th className="px-4 py-3">Thể loại</th>
              <th className="px-4 py-3 text-right">Rating</th>
              <th className="px-4 py-3 text-right">Est. Tải/ngày</th>
              <th className="px-4 py-3 text-right">Est. Doanh thu/ngày</th>
              <th className="px-4 py-3 text-right">Hành động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {results.slice(0, visible).map((g) => {
              const saved = watchlistGames.includes(g.id);
              const comparing = compareIds.includes(g.id);
              return (
                <tr key={g.id} className="hover:bg-slate-800/40 transition">
                  <td
                    onClick={() => setSelectedGame(g)}
                    className="px-4 py-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <GameIcon src={g.icon} size={36} />
                      <div className="min-w-0">
                        <button className="block text-left font-semibold text-white truncate max-w-[260px]">{g.title}</button>
                        <div className="text-xs text-slate-400 truncate max-w-[260px]">
                          {g.developer} • {g.platform.toUpperCase()}/{g.country.toUpperCase()}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300">{g.genre}</td>
                  <td className="px-4 py-3 text-right text-amber-300 font-medium">{g.score > 0 ? `${g.score}★` : '—'}</td>
                  <td className="px-4 py-3 text-right font-semibold text-white">
                    {formatCompact(g.metrics.estDailyDownloads)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-300">
                    {formatCurrency(g.metrics.estDailyRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => toggleCompare(g.id)}
                      aria-pressed={comparing}
                      aria-label={`So sánh ${g.title}`}
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        comparing
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      So sánh
                    </button>
                    <button
                      onClick={() => toggleWatchlistGame(g.id)}
                      aria-pressed={saved}
                      aria-label={`Lưu ${g.title}`}
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        saved
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      {saved ? 'Đã lưu' : 'Lưu'}
                    </button>
                  </td>
                </tr>
              );
            })}
            {results.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400 text-sm">
                  Không tìm thấy game phù hợp.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ShowMore
        shown={visible}
        total={results.length}
        onMore={() => setVisible((n) => n + PAGE_SIZE)}
      />
    </div>
  );
}
