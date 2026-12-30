import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency, gameLabelMeta } from '../lib/format';
import { useIsMobile } from '../lib/useIsMobile';
import type { EnrichedGame } from '../../scripts/types';

type Tab = 'rising' | 'breakout' | 'installs' | 'installGrowth' | 'topFree' | 'topGrossing';

// Below this, a high growth ratio is mostly noise from tiny totals
const MIN_DAILY_INSTALLS_FOR_GROWTH = 500;

const installGrowth = (g: EnrichedGame) => (g.metrics.installsDaily ?? 0) / (g.maxInstalls || 1);

// Install counts are worldwide, so the same game must appear once, not once per country
function uniqueByApp(games: EnrichedGame[]): EnrichedGame[] {
  const seen = new Set<string>();
  return games.filter((g) => !seen.has(g.storeId) && seen.add(g.storeId));
}

export function TrendingPage() {
  const { filteredGames, setSelectedGame, loading } = useData();
  const [tab, setTab] = useState<Tab>('rising');
  const isMobile = useIsMobile();
  const isInstallTab = tab === 'installs' || tab === 'installGrowth';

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
    if (tab === 'installs') {
      return uniqueByApp(filteredGames.filter((g) => (g.metrics.installsDaily ?? 0) > 0)).sort(
        (a, b) => (b.metrics.installsDaily ?? 0) - (a.metrics.installsDaily ?? 0)
      );
    }
    if (tab === 'installGrowth') {
      return uniqueByApp(
        filteredGames.filter((g) => (g.metrics.installsDaily ?? 0) >= MIN_DAILY_INSTALLS_FOR_GROWTH)
      ).sort((a, b) => installGrowth(b) - installGrowth(a));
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
    const top10 = ranked.slice(0, 10);
    const titleCounts = new Map<string, number>();
    const titlePlatformCounts = new Map<string, number>();
    for (const g of top10) {
      titleCounts.set(g.title, (titleCounts.get(g.title) ?? 0) + 1);
      const tp = `${g.title}::${g.platform}`;
      titlePlatformCounts.set(tp, (titlePlatformCounts.get(tp) ?? 0) + 1);
    }

    return top10.map((g) => {
      const hasDupTitle = (titleCounts.get(g.title) ?? 0) > 1;
      const hasDupSameOs = (titlePlatformCounts.get(`${g.title}::${g.platform}`) ?? 0) > 1;
      const baseName = g.title.length > 13 ? `${g.title.slice(0, 12)}…` : g.title;
      const osTag = g.platform === 'android' ? 'AND' : 'iOS';
      const suffix = hasDupSameOs
        ? ` (${osTag}·${g.country.toUpperCase()})`
        : hasDupTitle
          ? ` (${osTag})`
          : '';
      return {
        id: g.id,
        name: `${baseName}${suffix}`,
        fullTitle: g.title,
        platform: g.platform,
        country: g.country.toUpperCase(),
        downloads: isInstallTab ? (g.metrics.installsDaily ?? 0) : g.metrics.estDailyDownloads,
        revenue: g.metrics.estDailyRevenue,
        momentum: g.metrics.momentumScore,
      };
    });
  }, [ranked, isInstallTab]);

  if (loading) return <div className="py-20 text-center text-slate-400">Đang tải...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Flame className="w-5 h-5 text-amber-400" /> Xu Hướng & Bảng Xếp Hạng
        </h1>

        <div className="flex items-center flex-wrap gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs self-start">
          {[
            { id: 'rising', label: 'Rising' },
            { id: 'breakout', label: 'Breakout' },
            { id: 'installs', label: 'Tải thật' },
            { id: 'installGrowth', label: 'Tăng nhanh' },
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

      {isInstallTab && (
        <p className="text-xs text-slate-400">
          {tab === 'installs'
            ? 'Lượt tải mới mỗi ngày trên toàn cầu, tính từ bộ đếm của Google Play (trung bình tối đa 7 ngày).'
            : `Lượt tải mỗi ngày so với tổng lượt tải, chỉ xét game có từ ${MIN_DAILY_INSTALLS_FOR_GROWTH} lượt/ngày.`}{' '}
          Chỉ có Android vì App Store không công bố lượt tải.
        </p>
      )}

      {/* Top 10 Chart */}
      <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div className="text-sm font-semibold text-white">
            Top 10 —{' '}
            {tab === 'topGrossing'
              ? 'Ước tính Doanh thu/ngày ($)'
              : isInstallTab
                ? 'Lượt tải thật/ngày (toàn cầu)'
                : 'Ước tính Lượt tải/ngày'}
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Android
            </span>
            <span className="flex items-center gap-1.5 text-sky-300">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> iOS
            </span>
          </div>
        </div>
        <div className={isMobile ? 'h-80' : 'h-64'}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout={isMobile ? 'vertical' : 'horizontal'}
              margin={
                isMobile
                  ? { top: 4, right: 16, left: 4, bottom: 4 }
                  : { top: 5, right: 16, left: 4, bottom: 28 }
              }
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              {isMobile ? (
                <>
                  <XAxis
                    type="number"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickFormatter={(v) =>
                      tab === 'topGrossing' ? formatCurrency(Number(v)) : formatCompact(Number(v))
                    }
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={118}
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                    interval={0}
                  />
                </>
              ) : (
                <>
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    interval={0}
                    angle={-22}
                    textAnchor="end"
                    height={56}
                  />
                  <YAxis
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickFormatter={(v) =>
                      tab === 'topGrossing' ? formatCurrency(Number(v)) : formatCompact(Number(v))
                    }
                  />
                </>
              )}
              <Tooltip
                cursor={false}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload;
                  const isAndroid = item.platform === 'android';
                  return (
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-700 shadow-xl text-xs space-y-1">
                      <div className="font-bold text-white">{item.fullTitle}</div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            isAndroid
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {isAndroid ? 'Android' : 'iOS'}
                        </span>
                        <span className="text-slate-400">{item.country}</span>
                      </div>
                      <div className="text-cyan-300 font-semibold">
                        {tab === 'topGrossing'
                          ? `Est. Doanh thu: ${formatCurrency(item.revenue)}/ngày`
                          : `${isInstallTab ? 'Tải thật (toàn cầu)' : 'Est. Lượt tải'}: ${formatCompact(item.downloads)}/ngày`}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey={tab === 'topGrossing' ? 'revenue' : 'downloads'}
                radius={isMobile ? [0, 6, 6, 0] : [6, 6, 0, 0]}
                barSize={isMobile ? 16 : undefined}
                activeBar={(props: any) => {
                  const isAndroid = props?.payload?.platform === 'android';
                  return (
                    <Rectangle
                      {...props}
                      fill={isAndroid ? '#34d399' : '#38bdf8'}
                      stroke={isAndroid ? '#a7f3d0' : '#bae6fd'}
                      strokeWidth={1}
                    />
                  );
                }}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.id}
                    fill={entry.platform === 'android' ? '#059669' : '#0284c7'}
                  />
                ))}
              </Bar>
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
              <th className="px-4 py-3 text-right">Tải thật/ngày (toàn cầu)</th>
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
                  <td className="px-4 py-3 text-right font-semibold text-cyan-300">
                    {g.metrics.installsDaily == null ? (
                      <span className="text-slate-500">—</span>
                    ) : (
                      <>
                        {formatCompact(g.metrics.installsDaily)}
                        <div className="text-[11px] font-normal text-slate-500">
                          {(installGrowth(g) * 100).toFixed(1)}% tổng
                        </div>
                      </>
                    )}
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
            {ranked.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                  Không có game nào khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
