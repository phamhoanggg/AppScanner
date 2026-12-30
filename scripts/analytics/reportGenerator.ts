import type {
  AIReportInsight,
  CountryCode,
  DailyReport,
  EnrichedGame,
  NicheMetrics,
} from '../types.ts';
import { toClientGame } from '../output.ts';
import { buildSegments, rankMovers, rankNewReleases, segmentKey } from '../segments.ts';

function buildRuleBasedInsight(
  date: string,
  topNew: EnrichedGame[],
  topMovers: EnrichedGame[],
  topNiches: NicheMetrics[]
): AIReportInsight {
  const leadNiche = topNiches[0];
  const leadNew = topNew[0];
  const leadMover = topMovers[0];

  const executiveSummary = [
    `Báo cáo thị trường Mobile Game ngày ${date} ghi nhận`,
    leadNew
      ? `tựa game mới nổi bật nhất là "${leadNew.title}" (${leadNew.genre}, ${leadNew.platform.toUpperCase()}) với tốc độ tăng trưởng ~${leadNew.metrics.ratingVelocity} rating/ngày${leadNew.platform === 'android' ? ' toàn cầu' : ''} (~${leadNew.metrics.estDailyDownloads.toLocaleString()} lượt tải ước tính/ngày tại ${leadNew.country.toUpperCase()}).`
      : 'nhiều biến động đáng chú ý trên cả Google Play và App Store.',
    leadNiche
      ? `Về cơ hội ngách sản phẩm, "${leadNiche.name}" đang dẫn đầu bảng Opportunity Score (${leadNiche.opportunityScore}/100) với mức cạnh tranh ${leadNiche.competitionScore}/100 và tỉ lệ game mới lọt top đạt ${leadNiche.newcomerRate}%.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const trendingHighlights = [
    ...topMovers.slice(0, 3).map((g) => {
      const deltaText =
        g.metrics.rankDeltaFree && g.metrics.rankDeltaFree > 0
          ? `tăng +${g.metrics.rankDeltaFree} bậc Top Free`
          : `Momentum ${g.metrics.momentumScore}/100`;
      return `${g.title} (${g.genre} • ${g.platform.toUpperCase()}): ${deltaText}, ước tính ~${g.metrics.estDailyDownloads.toLocaleString()} tải/ngày & ~$${g.metrics.estDailyRevenue.toLocaleString()}/ngày.`;
    }),
    ...(leadMover ? [] : ['Chưa đủ dữ liệu so sánh nhiều ngày — hãy chạy crawl ngày tiếp theo để mở khóa chỉ số biến động hạng.']),
  ];

  const nicheOpportunities = topNiches.slice(0, 3).map((n) => ({
    nicheName: n.name,
    whyNow: `Opportunity ${n.opportunityScore}/100 (Demand ${n.demandScore}, Competition ${n.competitionScore}). ${n.indieRatio}% là studio vừa/nhỏ và ${n.newcomerRate}% game mới phát hành dưới 90 ngày đã lọt top.`,
    painPoints:
      n.sampleComplaints.length > 0
        ? n.sampleComplaints.slice(0, 2)
        : [
            `Điểm đánh giá trung bình hiện tại chỉ đạt ${n.avgRating}★ (Quality Gap ${n.qualityGapScore}/100) — dư địa lớn để tối ưu trải nghiệm người chơi và tần suất quảng cáo.`,
          ],
    gameConceptIdea: `Kết hợp core loop của "${n.name}" với meta nhẹ (collection/decor) và giảm quảng cáo ép buộc ở 5 màn đầu để vượt ngưỡng rating ${n.avgRating}★ hiện tại.`,
  }));

  const watchouts = [
    'Các ngách Red Ocean có tỉ lệ Big Publisher > 50% đòi hỏi ngân sách UA rất lớn — nên tránh đối đầu trực diện nếu làm team indie/nhỏ.',
    'Chỉ số lượt tải & doanh thu được ước tính từ bảng xếp hạng và tốc độ rating, nên kết hợp theo dõi liên tục 5–7 ngày trước khi chốt ý tưởng sản phẩm.',
  ];

  return {
    provider: 'rule_based',
    generatedAt: new Date().toISOString(),
    executiveSummary,
    trendingHighlights,
    nicheOpportunities,
    watchouts,
  };
}

async function generateWithGemini(
  apiKey: string,
  prompt: string
): Promise<AIReportInsight | null> {
  try {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-helium';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    });
    if (!res.ok) {
      console.warn('  [AI:Gemini] HTTP error:', res.status);
      return null;
    }
    const data: any = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    return {
      provider: 'gemini',
      generatedAt: new Date().toISOString(),
      executiveSummary: parsed.executiveSummary || '',
      trendingHighlights: Array.isArray(parsed.trendingHighlights) ? parsed.trendingHighlights : [],
      nicheOpportunities: Array.isArray(parsed.nicheOpportunities) ? parsed.nicheOpportunities : [],
      watchouts: Array.isArray(parsed.watchouts) ? parsed.watchouts : [],
    };
  } catch (err) {
    console.warn('  [AI:Gemini] Fallback to rule-based:', (err as Error).message);
    return null;
  }
}

async function generateWithOpenAI(
  apiKey: string,
  prompt: string
): Promise<AIReportInsight | null> {
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content: 'Bạn là chuyên gia phân tích thị trường Mobile Game (Market Intelligence Analyst). Trả lời bằng tiếng Việt dạng JSON hợp lệ.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      console.warn('  [AI:OpenAI] HTTP error:', res.status);
      return null;
    }
    const data: any = await res.json();
    const rawText = data?.choices?.[0]?.message?.content;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    return {
      provider: 'openai',
      generatedAt: new Date().toISOString(),
      executiveSummary: parsed.executiveSummary || '',
      trendingHighlights: Array.isArray(parsed.trendingHighlights) ? parsed.trendingHighlights : [],
      nicheOpportunities: Array.isArray(parsed.nicheOpportunities) ? parsed.nicheOpportunities : [],
      watchouts: Array.isArray(parsed.watchouts) ? parsed.watchouts : [],
    };
  } catch (err) {
    console.warn('  [AI:OpenAI] Fallback to rule-based:', (err as Error).message);
    return null;
  }
}

export async function generateDailyReport(
  date: string,
  countries: CountryCode[],
  games: EnrichedGame[],
  niches: NicheMetrics[]
): Promise<DailyReport> {
  const newReleases = rankNewReleases(games);
  const topMovers = rankMovers(games).slice(0, 10);

  const topGrossing = games
    .filter((g) => g.chartRanks.topGrossing !== undefined)
    .sort((a, b) => (a.chartRanks.topGrossing ?? 999) - (b.chartRanks.topGrossing ?? 999))
    .slice(0, 10);

  const spotlightNiches = niches
    .filter((n) => n.type === 'micro_niche')
    .sort((a, b) => b.opportunityScore - a.opportunityScore)
    .slice(0, 5);

  const fallbackNiches = spotlightNiches.length > 0 ? spotlightNiches : niches.slice(0, 5);

  // Build compact JSON context for optional AI
  const aiContext = {
    date,
    topNewBreakouts: newReleases.slice(0, 6).map((g) => ({
      title: g.title,
      platform: g.platform,
      genre: g.genre,
      daysSinceRelease: g.metrics.daysSinceRelease,
      score: g.score,
      estDailyDownloads: g.metrics.estDailyDownloads,
      estDailyRevenue: g.metrics.estDailyRevenue,
      ratingVelocity: g.metrics.ratingVelocity,
    })),
    topMovers: topMovers.slice(0, 6).map((g) => ({
      title: g.title,
      platform: g.platform,
      genre: g.genre,
      rankFree: g.chartRanks.topFree,
      rankDeltaFree: g.metrics.rankDeltaFree,
      momentumScore: g.metrics.momentumScore,
      estDailyDownloads: g.metrics.estDailyDownloads,
    })),
    topNiches: fallbackNiches.slice(0, 4).map((n) => ({
      name: n.name,
      opportunityScore: n.opportunityScore,
      demandScore: n.demandScore,
      competitionScore: n.competitionScore,
      newcomerRate: n.newcomerRate,
      indieRatio: n.indieRatio,
      avgRating: n.avgRating,
      sampleComplaints: n.sampleComplaints.slice(0, 3),
    })),
  };

  const prompt = `Dựa trên dữ liệu thị trường Mobile Game ngày ${date} sau đây:
${JSON.stringify(aiContext)}

Hãy trả về JSON đúng cấu trúc sau (bằng tiếng Việt, súc tích, sắc bén, thực chiến cho studio làm game mobile):
{
  "executiveSummary": "Đoạn tóm tắt 2-3 câu về bức tranh thị trường hôm nay",
  "trendingHighlights": ["3-4 gạch đầu dòng nhận định về các game mới hoặc đang trend mạnh"],
  "nicheOpportunities": [
    {
      "nicheName": "Tên ngách",
      "whyNow": "Tại sao nên làm ngách này lúc này",
      "painPoints": ["2 điểm yếu của đối thủ từ review hoặc rating"],
      "gameConceptIdea": "1 ý tưởng game cụ thể dễ triển khai để thắng trong ngách"
    }
  ],
  "watchouts": ["2 lưu ý rủi ro / cảnh báo cạnh tranh"]
}`;

  let aiInsight: AIReportInsight | null = null;
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (geminiKey) {
    console.log('  [Report] Generating AI insight via Gemini...');
    aiInsight = await generateWithGemini(geminiKey, prompt);
  } else if (openaiKey) {
    console.log('  [Report] Generating AI insight via OpenAI...');
    aiInsight = await generateWithOpenAI(openaiKey, prompt);
  }

  if (!aiInsight) {
    aiInsight = buildRuleBasedInsight(date, newReleases, topMovers, fallbackNiches);
  }

  const segments = buildSegments(games, countries);
  const topGrossingLeaders = topGrossing.slice(0, 8).map((g) => g.id);
  const listedIds = new Set([
    ...topGrossingLeaders,
    ...newReleases.slice(0, 8).map((g) => g.id),
    ...topMovers.slice(0, 8).map((g) => g.id),
    ...Object.values(segments).flatMap((s) => [...s.topNewBreakouts, ...s.topMomentumMovers]),
  ]);

  return {
    date,
    generatedAt: new Date().toISOString(),
    countries,
    kpis: {
      ...segments[segmentKey('all', 'all')].kpis,
      blueOceanNicheCount: niches.filter((n) => n.quadrant === 'blue_ocean').length,
    },
    topNewBreakouts: newReleases.slice(0, 8).map((g) => g.id),
    topMomentumMovers: topMovers.slice(0, 8).map((g) => g.id),
    topGrossingLeaders,
    spotlightNicheIds: fallbackNiches.map((n) => n.id),
    aiInsight,
    segments,
    games: Object.fromEntries(
      games.filter((g) => listedIds.has(g.id)).map((g) => [g.id, toClientGame(g)])
    ),
    niches: fallbackNiches,
  };
}
