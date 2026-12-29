import { useEffect, useMemo, useState } from 'react';
import { Bookmark, Compass, Sparkles, X } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { useData } from '../context/DataContext';
import { formatCompact, formatCurrency, quadrantMeta } from '../lib/format';
import { analyzeNicheWithAI, type StructuredAIAnalysis } from '../lib/aiClient';
import { AIAnalysisModal } from '../components/AIAnalysisModal';
import { GameIcon } from '../components/GameIcon';
import { useDialog } from '../lib/useDialog';
import { analyzeNiches } from '../../scripts/analytics/nicheAnalyzer';
import crawlerConfig from '../../config/crawler.config.json';
import type { EnrichedGame, NicheMetrics } from '../../scripts/types';

export function NicheFinderPage() {
  const {
    niches: marketNiches,
    filteredGames,
    platformFilter,
    countryFilter,
    gameById,
    setSelectedGame,
    watchlistNiches,
    toggleWatchlistNiche,
    loading,
  } = useData();
  const [nicheType, setNicheType] = useState<'micro_niche' | 'genre' | 'all'>('micro_niche');
  const [activeNiche, setActiveNiche] = useState<NicheMetrics | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiData, setAiData] = useState<StructuredAIAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // niches.json covers every market; with a filter on, score the niches again for that slice only.
  const isFiltered = platformFilter !== 'all' || countryFilter !== 'all';
  const niches = useMemo(
    () => (isFiltered ? analyzeNiches(filteredGames, crawlerConfig) : marketNiches),
    [isFiltered, filteredGames, marketNiches]
  );
  const drawerRef = useDialog<HTMLDivElement>(activeNiche !== null, () => setActiveNiche(null));

  // A drawer left open would keep showing the figures of the previous filter.
  useEffect(() => setActiveNiche(null), [platformFilter, countryFilter]);

  const visibleNiches = useMemo(() => {
    return niches.filter((n) => (nicheType === 'all' ? true : n.type === nicheType));
  }, [niches, nicheType]);

  const scatterData = useMemo(() => {
    return visibleNiches.map((n) => ({
      ...n,
      x: n.competitionScore,
      y: n.demandScore,
      z: Math.max(80, Math.min(800, Math.sqrt(n.totalEstDailyDownloads) * 2)),
    }));
  }, [visibleNiches]);

  const openNiche = (n: NicheMetrics) => {
    setActiveNiche(n);
    setAiData(null);
    setAiError(null);
  };

  const activeTopGames: EnrichedGame[] = useMemo(() => {
    if (!activeNiche) return [];
    return activeNiche.topGameIds
      .map((id) => gameById.get(id))
      .filter((g): g is EnrichedGame => Boolean(g));
  }, [activeNiche, gameById]);

  const handleAnalyzeNiche = async () => {
    if (!activeNiche) return;
    setAiModalOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeNicheWithAI(activeNiche, activeTopGames);
      setAiData(res);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-slate-400">Đang phân tích ngách...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Compass className="w-5 h-5 text-emerald-400" /> Tìm Ngách Tiềm Năng
        </h1>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs self-start">
          {[
            { id: 'micro_niche', label: 'Micro-Niches' },
            { id: 'genre', label: 'Thể loại chính' },
            { id: 'all', label: 'Tất cả' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setNicheType(t.id as any)}
              aria-pressed={nicheType === t.id}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                nicheType === t.id ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2x2 Opportunity Matrix */}
      <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="text-sm font-semibold text-white">
            Ma trận Demand vs. Competition
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Blue Ocean
            </span>
            <span className="flex items-center gap-1.5 text-cyan-300">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" /> Rising Trend
            </span>
            <span className="flex items-center gap-1.5 text-rose-300">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Red Ocean
            </span>
          </div>
        </div>

        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 16, right: 24, bottom: 20, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                type="number"
                dataKey="x"
                name="Competition"
                domain={[0, 100]}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                label={{
                  value: 'Mức độ cạnh tranh (Thấp ← → Cao)',
                  position: 'insideBottom',
                  offset: -10,
                  fill: '#94a3b8',
                  fontSize: 12,
                }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="Demand"
                domain={[0, 100]}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                label={{
                  value: 'Nhu cầu (Demand)',
                  angle: -90,
                  position: 'insideLeft',
                  fill: '#94a3b8',
                  fontSize: 12,
                }}
              />
              <ZAxis type="number" dataKey="z" range={[100, 700]} />
              <ReferenceLine x={45} stroke="#334155" strokeDasharray="4 4" />
              <ReferenceLine y={55} stroke="#334155" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as NicheMetrics;
                  const q = quadrantMeta(item.quadrant);
                  return (
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-700 shadow-xl text-xs space-y-1">
                      <div className="font-bold text-white">{item.name}</div>
                      <div className="text-emerald-300 font-semibold">
                        Opportunity: {item.opportunityScore}/100 ({q.shortLabel})
                      </div>
                      <div className="text-slate-300">
                        Demand: {item.demandScore} • Competition: {item.competitionScore}
                      </div>
                      <div className="text-slate-400">
                        Indie: {item.indieRatio}% • Game mới &lt;90d: {item.newcomerRate}% • Avg: {item.avgRating}★
                      </div>
                    </div>
                  );
                }}
              />
              <Scatter
                data={scatterData}
                onClick={(point: any) => {
                  if (point?.id) openNiche(point as NicheMetrics);
                }}
                className="cursor-pointer"
              >
                {scatterData.map((entry) => (
                  <Cell key={entry.id} fill={quadrantMeta(entry.quadrant).color} fillOpacity={0.85} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Ranked Niches Table */}
      <div className="rounded-2xl bg-[#111827] border border-slate-800/80 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-900/50">
            <tr>
              <th className="px-4 py-3">Ngách sản phẩm</th>
              <th className="px-4 py-3">Phân vùng</th>
              <th className="px-4 py-3 text-right">Opportunity</th>
              <th className="px-4 py-3 text-right">Demand</th>
              <th className="px-4 py-3 text-right">Competition</th>
              <th className="px-4 py-3 text-right">Indie %</th>
              <th className="px-4 py-3 text-right">Newcomer %</th>
              <th className="px-4 py-3 text-right">Quality Gap</th>
              <th className="px-4 py-3 text-right">Est. Quy mô/ngày</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {visibleNiches.map((n) => {
              const q = quadrantMeta(n.quadrant);
              return (
                <tr
                  key={n.id}
                  onClick={() => openNiche(n)}
                  className="hover:bg-slate-800/50 cursor-pointer transition"
                >
                  <td className="px-4 py-3">
                    <button className="font-semibold text-white text-left">{n.name}</button>
                    <div className="text-xs text-slate-400">
                      {n.gameCount} games • Avg {n.avgRating}★
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${q.badgeClass}`}>
                      {q.shortLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-emerald-300">
                    {n.opportunityScore}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-cyan-300">{n.demandScore}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-200">{n.competitionScore}</td>
                  <td className="px-4 py-3 text-right text-slate-200">{n.indieRatio}%</td>
                  <td className="px-4 py-3 text-right text-slate-200">{n.newcomerRate}%</td>
                  <td className="px-4 py-3 text-right text-amber-300 font-mono">{n.qualityGapScore}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="text-white font-semibold">{formatCompact(n.totalEstDailyDownloads)} tải</div>
                    <div className="text-xs text-emerald-400">{formatCurrency(n.totalEstDailyRevenue)}</div>
                  </td>
                </tr>
              );
            })}
            {visibleNiches.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-slate-400 text-sm">
                  Không đủ game để phân tích ngách với bộ lọc này.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Niche Drill-Down Modal / Drawer */}
      {activeNiche && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={(e) => e.target === e.currentTarget && setActiveNiche(null)}
        >
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={activeNiche.name}
            tabIndex={-1}
            className="outline-none w-full max-w-2xl bg-[#0F1524] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    quadrantMeta(activeNiche.quadrant).badgeClass
                  }`}
                >
                  {quadrantMeta(activeNiche.quadrant).label}
                </span>
                <h2 className="text-xl font-bold text-white mt-2">{activeNiche.name}</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activeNiche.gameCount} games phân tích • Tuổi TB: {activeNiche.avgAgeDays} ngày • Rating TB:{' '}
                  {activeNiche.avgRating}★
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleWatchlistNiche(activeNiche.id)}
                  className={`p-2 rounded-lg border ${
                    watchlistNiches.includes(activeNiche.id)
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-700'
                  }`}
                  title="Lưu ngách"
                  aria-label="Lưu ngách"
                  aria-pressed={watchlistNiches.includes(activeNiche.id)}
                >
                  <Bookmark className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setActiveNiche(null)}
                  aria-label="Đóng"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[11px] text-slate-400">Opportunity</div>
                <div className="text-xl font-bold text-emerald-300">{activeNiche.opportunityScore}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[11px] text-slate-400">Demand</div>
                <div className="text-xl font-bold text-cyan-300">{activeNiche.demandScore}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[11px] text-slate-400">Competition</div>
                <div className="text-xl font-bold text-rose-300">{activeNiche.competitionScore}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[11px] text-slate-400">Quality Gap</div>
                <div className="text-xl font-bold text-amber-300">{activeNiche.qualityGapScore}</div>
              </div>
            </div>

            {/* Emerging Keywords */}
            {activeNiche.emergingKeywords.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-400 uppercase">Từ khóa nổi bật trong ngách</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeNiche.emergingKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="text-xs px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20"
                    >
                      #{kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Pain points */}
            {activeNiche.sampleComplaints.length > 0 && (
              <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
                <div className="text-xs font-semibold text-rose-300 uppercase">
                  Phàn nàn từ người chơi trong ngách (Cơ hội cải tiến)
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                  {activeNiche.sampleComplaints.map((c, idx) => (
                    <li key={idx}>"{c}"</li>
                  ))}
                </ul>
              </div>
            )}

            {/* AI Concept Generator */}
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-emerald-500/10 to-cyan-500/5 border border-emerald-500/30 flex items-center justify-between">
              <div className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" /> AI Phân tích & Gợi ý Concept
              </div>
              <button
                onClick={handleAnalyzeNiche}
                disabled={aiLoading}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 text-xs font-bold"
              >
                {aiLoading ? 'Đang chạy...' : 'Chạy AI'}
              </button>
            </div>

            {/* Top Games in Niche */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400 uppercase">
                Top Game trong ngách ({activeTopGames.length})
              </div>
              <div className="space-y-2">
                {activeTopGames.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedGame(g)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition"
                  >
                    <GameIcon src={g.icon} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">{g.title}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {g.developer} • {g.score}★ • {g.platform.toUpperCase()}
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="text-cyan-300 font-semibold">{formatCompact(g.metrics.estDailyDownloads)}/d</div>
                      <div className="text-emerald-400">{formatCurrency(g.metrics.estDailyRevenue)}/d</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      <AIAnalysisModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        loading={aiLoading}
        error={aiError}
        data={aiData}
        onRetry={handleAnalyzeNiche}
      />
    </div>
  );
}
