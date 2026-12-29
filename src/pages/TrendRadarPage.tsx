import { useMemo, useState } from 'react';
import { ExternalLink, Radio, Search, Sparkles } from 'lucide-react';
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
import { formatCompact } from '../lib/format';
import { useIsMobile } from '../lib/useIsMobile';
import { analyzeTrendsWithAI, type StructuredAIAnalysis } from '../lib/aiClient';
import { AIAnalysisModal } from '../components/AIAnalysisModal';

type TrendTab = 'wechat' | 'search' | 'social';

const CHANNEL_LABELS: Record<string, string> = {
  youtube: 'YouTube',
  youtube_api: 'YouTube API',
  reddit_api: 'Reddit',
  twitch_api: 'Twitch',
  steam_indie: 'Steam',
  industry_deep_dive: 'Phân tích',
  google: 'Google',
  google_play: 'CH Play',
  wechat_china: 'WeChat/CN',
  social_viral: 'MXH',
  indie_radar: 'itch.io',
  google_trends: 'Trends',
};

export function TrendRadarPage() {
  const { trends, loading } = useData();
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<TrendTab>('wechat');
  const [searchChannel, setSearchChannel] = useState<'all' | 'youtube' | 'google_play' | 'google'>('all');
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiData, setAiData] = useState<StructuredAIAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const filteredSuggestions = useMemo(() => {
    const list = trends?.searchSuggestions ?? [];
    if (searchChannel === 'all') return list;
    return list.filter((s) => s.channel === searchChannel);
  }, [trends, searchChannel]);

  const handleRunAI = async () => {
    if (!trends) return;
    setAiModalOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await analyzeTrendsWithAI(trends);
      setAiData(res);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) return <div className="py-20 text-center text-slate-400">Đang tải...</div>;

  if (!trends) {
    return (
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-sm text-slate-300">
        Chưa có dữ liệu Trend Radar (`public/data/trends.json`). Hãy chạy <code className="text-cyan-300">npm run crawl:quick</code>.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Radio className="w-5 h-5 text-cyan-400" /> Radar Xu Hướng MXH, Search & WeChat
        </h1>

        <button
          onClick={handleRunAI}
          disabled={aiLoading}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold self-start transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {aiLoading ? 'Đang tổng hợp...' : 'AI Tổng hợp Trend'}
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="text-xs text-slate-400">WeChat / China Radar</div>
          <div className="text-2xl font-bold text-emerald-300 mt-1">{trends.summary.wechatChinaCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="text-xs text-slate-400">Từ khóa User tìm kiếm</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1">{trends.summary.searchSuggestionsCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="text-xs text-slate-400">Tín hiệu MXH & Indie</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{trends.summary.socialViralCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#111827] border border-slate-800/80">
          <div className="text-xs text-slate-400">Spike mới hôm nay</div>
          <div className="text-2xl font-bold text-white mt-1">{trends.summary.newSpikesCount}</div>
        </div>
      </div>

      {/* Keyword Spikes Chart */}
      {trends.keywordSpikes.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
          <div className="text-sm font-semibold text-white">Keyword & Mechanic Spike Score</div>
          <div className={isMobile ? 'h-72' : 'h-56'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={trends.keywordSpikes.slice(0, 10)}
                layout={isMobile ? 'vertical' : 'horizontal'}
                margin={
                  isMobile
                    ? { top: 4, right: 16, left: 4, bottom: 4 }
                    : { top: 5, right: 12, left: 0, bottom: 20 }
                }
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                {/* No fragments here: recharts 2 does not find axes inside a React 19 fragment. */}
                {isMobile ? (
                  <XAxis type="number" domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                ) : (
                  <XAxis
                    dataKey="keyword"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={52}
                  />
                )}
                {isMobile ? (
                  <YAxis
                    type="category"
                    dataKey="keyword"
                    width={110}
                    tick={{ fill: '#cbd5e1', fontSize: 11 }}
                    interval={0}
                  />
                ) : (
                  <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                )}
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
                  dataKey="spikeScore"
                  name="Spike Score"
                  fill="#0891b2"
                  barSize={isMobile ? 16 : undefined}
                  activeBar={{ fill: '#22d3ee', stroke: '#a5f3fc', strokeWidth: 1 }}
                  radius={isMobile ? [0, 6, 6, 0] : [6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {trends.keywordSpikes.map((k) => (
              <span
                key={k.keyword}
                className="text-[11px] px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200 flex items-center gap-1.5"
              >
                <span className="font-semibold text-cyan-300">{k.keyword}</span>
                <span className="text-slate-400">({k.mentions})</span>
                {k.channels.map((c) => (
                  <span key={c} className="text-[9px] px-1 py-0.2 rounded bg-slate-800 text-slate-400">
                    {CHANNEL_LABELS[c] ?? c}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs w-fit">
        {[
          { id: 'wechat', label: `WeChat & China (${trends.wechatChinaSignals.length})` },
          { id: 'search', label: `Search Demand (${trends.searchSuggestions.length})` },
          { id: 'social', label: `MXH & Indie (${trends.socialViralSignals.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as TrendTab)}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              tab === t.id ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'search' ? (
        <div className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'youtube', 'google_play', 'google'] as const).map((ch) => (
              <button
                key={ch}
                onClick={() => setSearchChannel(ch)}
                className={`px-2.5 py-1 rounded-lg border ${
                  searchChannel === ch
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                {ch === 'all' ? 'Tất cả' : CHANNEL_LABELS[ch]}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredSuggestions.map((s, idx) => (
              <div
                key={`${s.channel}-${s.term}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="text-slate-100 truncate">{s.term}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {s.isNew && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                      NEW
                    </span>
                  )}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                    {CHANNEL_LABELS[s.channel]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {(tab === 'wechat' ? trends.wechatChinaSignals : trends.socialViralSignals).map((item) => (
            <a
              key={item.id}
              href={item.link}
              target="_blank"
              rel="noreferrer"
              className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-[#111827] hover:bg-slate-800/80 border border-slate-800/80 transition"
            >
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-medium text-white leading-snug">{item.title}</div>
                <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-400">
                  <span className="text-cyan-400 font-medium">{item.sourceName}</span>
                  <span>• {item.publishedAt}</span>
                  {item.engagement?.views !== undefined && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] font-semibold">
                      {formatCompact(item.engagement.views)} views
                    </span>
                  )}
                  {item.engagement?.upvotes !== undefined && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                      ▲ {formatCompact(item.engagement.upvotes)} • {item.engagement.comments ?? 0} cmt
                    </span>
                  )}
                  {item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            </a>
          ))}
        </div>
      )}
      <AIAnalysisModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        loading={aiLoading}
        error={aiError}
        data={aiData}
        onRetry={handleRunAI}
      />
    </div>
  );
}
