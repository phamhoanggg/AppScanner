import { useEffect, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Info,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { loadGameHistory, useData } from '../context/DataContext';
import { useDialog } from '../lib/useDialog';
import { GameIcon } from './GameIcon';
import { confidenceMeta, formatCompact, formatCurrency, gameLabelMeta } from '../lib/format';
import { analyzeGameWithAI, type StructuredAIAnalysis } from '../lib/aiClient';
import { AIAnalysisModal } from './AIAnalysisModal';
import type { GameHistoryPoint } from '../../scripts/types';

export function GameDetailDrawer() {
  const { selectedGame, setSelectedGame, reportIndex, watchlistGames, toggleWatchlistGame } = useData();
  const [gameHistory, setGameHistory] = useState<GameHistoryPoint[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const drawerRef = useDialog<HTMLDivElement>(selectedGame !== null, () => setSelectedGame(null));
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiResult, setAiResult] = useState<StructuredAIAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    setAiModalOpen(false);
    setAiResult(null);
    setAiError(null);
    setAiLoading(false);
  }, [selectedGame?.id]);

  const gameId = selectedGame?.id;
  useEffect(() => {
    if (!gameId) return;
    let cancelled = false;
    setGameHistory(null);
    setHistoryFailed(false);
    loadGameHistory(gameId)
      .then((points) => {
        if (!cancelled) setGameHistory(points);
      })
      .catch(() => {
        if (!cancelled) setHistoryFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [gameId]);

  if (!selectedGame) return null;

  // Opened from an older report: the figures below are the ones recorded that day.
  const isPastSnapshot = reportIndex.length > 0 && selectedGame.lastSeenDate < reportIndex[0].date;
  const isSaved = watchlistGames.includes(selectedGame.id);
  const conf = confidenceMeta(selectedGame.metrics.confidence);

  const handleRunAI = async () => {
    setAiModalOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeGameWithAI(selectedGame);
      setAiResult(res);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={(e) => e.target === e.currentTarget && setSelectedGame(null)}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={selectedGame.title}
        tabIndex={-1}
        className="outline-none w-full max-w-xl bg-[#0F1524] border-l border-slate-800 h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start gap-4">
          <GameIcon src={selectedGame.icon} size={64} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] uppercase font-bold px-2 py-0.5 rounded bg-slate-800 text-cyan-300">
                {selectedGame.platform} • {selectedGame.country}
              </span>
              {selectedGame.metrics.isNewRelease && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                  NEW ({selectedGame.metrics.daysSinceRelease}d)
                </span>
              )}
              {isPastSnapshot && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                  Số liệu ngày {selectedGame.lastSeenDate}
                </span>
              )}
              <span className={`text-[11px] px-2 py-0.5 rounded border ${conf.badgeClass}`}>
                {conf.label}
              </span>
              {(selectedGame.metrics.labels ?? []).map((lbl) => {
                const m = gameLabelMeta(lbl);
                return (
                  <span
                    key={lbl}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${m.badgeClass}`}
                  >
                    {m.text}
                  </span>
                );
              })}
            </div>
            <h2 className="text-lg font-bold text-white mt-1 leading-snug">{selectedGame.title}</h2>
            <p className="text-xs text-slate-400">
              {selectedGame.developer} • {selectedGame.genre}{' '}
              {selectedGame.metrics.isBigPublisher ? '(Big Studio)' : '(Indie / Mid-size)'}
            </p>
          </div>
          <button
            onClick={() => setSelectedGame(null)}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Actions & UA Creative Research Links */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => toggleWatchlistGame(selectedGame.id)}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border transition ${
                isSaved
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              {isSaved ? 'Đang theo dõi' : 'Lưu Watchlist'}
            </button>
            <a
              href={selectedGame.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100"
            >
              Store <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={`https://appmagic.rocks/top-charts/apps?search=${encodeURIComponent(selectedGame.title)}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/30"
            >
              AppMagic <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            <span className="text-slate-500 mr-1">UA Creative:</span>
            <a
              href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${encodeURIComponent(selectedGame.title)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/25 transition"
            >
              Meta Ads <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?keyword=${encodeURIComponent(selectedGame.title)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/25 transition"
            >
              TikTok Ads <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://adstransparency.google.com/?text=${encodeURIComponent(selectedGame.developer)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/25 transition"
            >
              Google Ads <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Key Metrics */}
        <div className="grid grid-cols-2 gap-3">
          {selectedGame.maxInstalls ? (
            <div className="col-span-2 p-3.5 rounded-xl bg-slate-900/90 border border-cyan-500/30">
              <div className="text-xs text-slate-400">Lượt tải thật trên Google Play (toàn cầu)</div>
              <div className="text-xl font-bold text-cyan-300 mt-0.5">
                {selectedGame.maxInstalls.toLocaleString('en-US')}
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedGame.metrics.installsDaily == null
                  ? 'Cần thêm một lần crawl để tính lượt tải mỗi ngày'
                  : `${formatCompact(selectedGame.metrics.installsDaily)} / ngày, trung bình ${selectedGame.metrics.installsWindowDays} ngày gần nhất`}
              </div>
            </div>
          ) : null}
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-xs text-slate-400">
              Est. Lượt tải / ngày ({selectedGame.country.toUpperCase()})
            </div>
            <div className="text-xl font-bold text-cyan-300 mt-0.5">
              {formatCompact(selectedGame.metrics.estDailyDownloads)}
            </div>
            <div className="text-[11px] text-slate-500">
              ~{formatCompact(selectedGame.metrics.estMonthlyDownloads)} / tháng
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-xs text-slate-400">Est. Doanh thu / ngày</div>
            <div className="text-xl font-bold text-emerald-300 mt-0.5">
              {formatCurrency(selectedGame.metrics.estDailyRevenue)}
            </div>
            <div className="text-[11px] text-slate-500">
              ~{formatCurrency(selectedGame.metrics.estMonthlyRevenue)} / tháng
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-xs text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-amber-400" /> Rising / Popularity
            </div>
            <div className="text-xl font-bold text-white mt-0.5 flex items-baseline gap-2">
              <span className="text-emerald-300">{selectedGame.metrics.risingScore ?? selectedGame.metrics.momentumScore}</span>
              <span className="text-xs text-slate-500 font-normal">/</span>
              <span className="text-cyan-300 text-base">{selectedGame.metrics.popularityScore ?? selectedGame.metrics.momentumScore}</span>
            </div>
            <div className="text-[11px] text-slate-500">
              Velocity: +{selectedGame.metrics.ratingVelocity} ratings/ngày
              {selectedGame.platform === 'android' && ' (toàn cầu)'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="text-xs text-slate-400 flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-amber-400" /> Rating & Tuổi game
            </div>
            <div className="text-xl font-bold text-white mt-0.5">
              {selectedGame.score > 0 ? `${selectedGame.score}★` : '—'}
              <span className="text-xs text-slate-500 font-normal ml-1.5">
                ({formatCompact(selectedGame.ratings)})
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              Phát hành: {selectedGame.released ?? 'Không rõ'}
              {selectedGame.platform === 'android' && ' • rating toàn cầu'}
            </div>
          </div>
        </div>

        {/* Why Detected */}
        {selectedGame.metrics.whyDetected && selectedGame.metrics.whyDetected.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-1">Lý do phát hiện:</span>
            {selectedGame.metrics.whyDetected.map((reason, idx) => (
              <span
                key={idx}
                className="text-[11px] px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-200 border border-cyan-500/25"
              >
                {reason}
              </span>
            ))}
          </div>
        )}

        {/* Estimation Transparency */}
        <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs text-slate-400 flex items-start gap-2">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <span className="text-slate-200 font-medium">Cơ sở ước tính: </span>
            {selectedGame.metrics.estimationBasis || 'Heuristic từ metadata Store'}
          </div>
        </div>

        {/* History Chart */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="text-sm font-semibold text-white mb-3">
            Lịch sử ước tính lượt tải & doanh thu {gameHistory && ` (${gameHistory.length} ngày ghi nhận)`}
          </div>
          {gameHistory === null ? (
            <div className="text-xs text-slate-400 py-4 text-center">
              {historyFailed ? 'Không tải được lịch sử.' : 'Đang tải lịch sử...'}
            </div>
          ) : gameHistory.length >= 2 ? (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gameHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="estDailyDownloads"
                    name="Est. Downloads/ngày"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="estDailyRevenue"
                    name="Est. Revenue ($/ngày)"
                    stroke="#34d399"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="text-xs text-slate-400 py-4 text-center">
              Cần &ge; 2 ngày dữ liệu để vẽ biểu đồ xu hướng.
            </div>
          )}
        </div>

        {/* Monetization & Ranks */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium">Thứ hạng hiện tại</div>
            <div>Top Free: {selectedGame.chartRanks.topFree ? `#${selectedGame.chartRanks.topFree}` : '—'}</div>
            <div>Top Grossing: {selectedGame.chartRanks.topGrossing ? `#${selectedGame.chartRanks.topGrossing}` : '—'}</div>
            <div>Top Paid: {selectedGame.chartRanks.topPaid ? `#${selectedGame.chartRanks.topPaid}` : '—'}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
            <div className="text-slate-400 font-medium">Kiếm tiền (Monetization)</div>
            <div>Giá: {selectedGame.free ? 'Miễn phí' : `$${selectedGame.price}`}</div>
            <div>IAP: {selectedGame.offersIAP ? selectedGame.iapRange || 'Có' : 'Không'}</div>
            <div>Quảng cáo: {selectedGame.adSupported ? 'Có Ads' : 'Không rõ'}</div>
          </div>
        </div>

        {/* Sample Complaints */}
        {selectedGame.sampleComplaints && selectedGame.sampleComplaints.length > 0 && (
          <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
            <div className="text-xs font-semibold text-rose-300 uppercase tracking-wider">
              Pain-points từ review 1–3 sao
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
              {selectedGame.sampleComplaints.map((c, idx) => (
                <li key={idx}>"{c}"</li>
              ))}
            </ul>
          </div>
        )}

        {/* On-Demand AI Trigger */}
        <div className="p-3.5 rounded-xl bg-gradient-to-br from-cyan-500/10 to-emerald-500/5 border border-cyan-500/30 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
            <Sparkles className="w-4 h-4 text-cyan-400" /> Phân tích chuyên sâu bằng AI
          </div>
          <button
            onClick={handleRunAI}
            disabled={aiLoading}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition"
          >
            {aiLoading ? 'Đang chạy...' : 'Chạy AI'}
          </button>
        </div>
      </div>

      <AIAnalysisModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        loading={aiLoading}
        error={aiError}
        data={aiResult}
        onRetry={handleRunAI}
      />
    </div>
  );
}
