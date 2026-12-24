import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency, gameLabelMeta } from '../lib/format';

type Tab = 'rising' | 'breakout' | 'topFree' | 'topGrossing';

export function TrendingPage() {
  const { filteredGames, setSelectedGame, loading } = useData();
  const [tab, setTab] = useState<Tab>('rising');

  const ranked = useMemo(() => {
    if (tab === 'topFree') {
      return filteredGames
        .filter((g) => g.chartRanks.topFree !== undefined)
        .sort((a, b) => (a.chartRanks.topFree ?? 999) - (b.chartRanks.topFree ?? 999));
    }
    if (tab === 'topGrossing') {
      return filteredGames
        .filter((g) => g.chartRanks.topGrossing !== undefined)
        .sort((a, b) => (a.chartRanks.topGrossing ?? 999) - (b.chartRanks.topGrossing ?? 999));
    }
    if (tab === 'breakout') {
      return filteredGames
        .filter((g) => (g.metrics.labels ?? []).includes('breakout_candidate'))
        .sort((a, b) => (b.metrics.risingScore ?? b.metrics.momentumScore) - (a.metrics.risingScore ?? a.metrics.momentumScore));
    }
    return [...filteredGames].sort(
      (a, b) => (b.metrics.risingScore ?? b.metrics.momentumScore) - (a.metrics.risingScore ?? a.metrics.momentumScore)
    );
  }, [filteredGames, tab]);

  const chartData = useMemo(() => {
    return ranked.slice(0, 10).map((g) => ({
      name: g.title.length > 16 ? `${g.title.slice(0, 15)}…` : g.title,
      downloads: g.metrics.estDailyDownloads,
      revenue: g.metrics.estDailyRevenue,
      momentum: g.metrics.momentumScore,
    }));
  }, [ranked]);

  if (loading) return <div className="py-20 text-center text-slate-400">Đang tải...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Flame className="w-5 h-5 text-amber-400" /> Xu Hướng & Bảng Xếp Hạng
        </h1>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs self-start">
          {[
            { id: 'rising', label: 'Rising' },
            { id: 'breakout', label: 'Breakout' },
            { id: 'topFree', label: 'Top Free' },
            { id: 'topGrossing', label: 'Top Grossing' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as Tab)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                tab === t.id ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top 10 Chart */}
      <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80">
        <div className="text-sm font-semibold text-white mb-4">
          Top 10 — {tab === 'topGrossing' ? 'Ước tính Doanh thu/ngày ($)' : 'Ước tính Lượt tải/ngày'}
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 5, right: 16, left: 0, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="name"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                interval={0}
                angle={-15}
                textAnchor="end"
              />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip
                cursor={false}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
              />
              <Bar
                dataKey={tab === 'topGrossing' ? 'revenue' : 'downloads'}
                name={tab === 'topGrossing' ? 'Est. Revenue ($/ngày)' : 'Est. Downloads/ngày'}
                fill={tab === 'topGrossing' ? '#059669' : '#0891b2'}
                activeBar={{
                  fill: tab === 'topGrossing' ? '#34d399' : '#22d3ee',
                  stroke: tab === 'topGrossing' ? '#a7f3d0' : '#a5f3fc',
                  strokeWidth: 1,
                }}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Ranked Table */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800/80 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-900/50">
            <tr>
              <th className="px-4 py-3 w-16">#</th>
              <th className="px-4 py-3">Game</th>
              <th className="px-4 py-3">Nhãn & Lý do</th>
              <th className="px-4 py-3 text-center">Biến động</th>
              <th className="px-4 py-3 text-right">Rising</th>
              <th className="px-4 py-3 text-right">Est. Tải/ngày</th>
              <th className="px-4 py-3 text-right">Est. Doanh thu/ngày</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {ranked.slice(0, 50).map((g, idx) => {
              const rank =
                tab === 'topFree'
                  ? g.chartRanks.topFree
                  : tab === 'topGrossing'
                    ? g.chartRanks.topGrossing
                    : idx + 1;
              const delta =
                tab === 'topGrossing' ? g.metrics.rankDeltaGrossing : g.metrics.rankDeltaFree;

              return (
                <tr
                  key={g.id}
                  onClick={() => setSelectedGame(g)}
                  className="hover:bg-slate-800/50 cursor-pointer transition"
                >
                  <td className="px-4 py-3 font-mono font-bold text-slate-300">#{rank}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {g.icon ? (
                        <img src={g.icon} alt={g.title} className="w-9 h-9 rounded-xl object-cover shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-slate-800 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate max-w-[260px]">{g.title}</div>
                        <div className="text-xs text-slate-400 truncate max-w-[260px]">
                          {g.developer} •{' '}
                          <span className="uppercase text-cyan-400">{g.platform}</span>/{g.country.toUpperCase()}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 flex-wrap">
                      {(g.metrics.labels ?? []).slice(0, 2).map((lbl) => {
                        const m = gameLabelMeta(lbl);
                        return (
                          <span
                            key={lbl}
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${m.badgeClass}`}
                          >
                            {m.text}
                          </span>
                        );
                      })}
                    </div>
                    {g.metrics.whyDetected?.[0] && (
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[190px]">
                        {g.metrics.whyDetected[0]}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {delta && delta > 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-400">
                        <ArrowUp className="w-3.5 h-3.5" />+{delta}
                      </span>
                    ) : delta && delta < 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-400">
                        <ArrowDown className="w-3.5 h-3.5" />
                        {delta}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 font-mono text-xs font-bold">
                      {g.metrics.risingScore ?? g.metrics.momentumScore}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-white">
                    {formatCompact(g.metrics.estDailyDownloads)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-emerald-300">
                    {formatCurrency(g.metrics.estDailyRevenue)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
