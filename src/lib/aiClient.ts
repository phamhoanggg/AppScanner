import type { EnrichedGame, NicheMetrics, TrendRadarDataset } from '../../scripts/types';
import { loadAISettings } from './storage';
import type { ExtractedFrame } from './mediaExtractor';

export interface VisualFingerprint {
  detectedGenre: string;
  coreMechanic: string;
  artStyle: string;
  theme: string;
  cameraView: string;
  uiClues: string[];
  searchKeywords: string[];
  possibleReferenceTitles: string[];
  matchedNicheIds: string[];
  summary: string;
}

export interface StructuredAISection {
  heading: string;
  tone?: 'cyan' | 'emerald' | 'amber' | 'rose';
  bullets: string[];
}

export interface StructuredAIAnalysis {
  title: string;
  subtitle?: string;
  verdict: string;
  badge?: string;
  sections: StructuredAISection[];
  actionIdea?: {
    title: string;
    description: string;
  };
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-helium',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
];

async function callGemini(
  apiKey: string,
  prompt: string,
  preferredModel?: string,
  expectJson = false,
  frames: ExtractedFrame[] = []
): Promise<string> {
  const models = preferredModel?.trim()
    ? [preferredModel.trim(), ...GEMINI_FALLBACK_MODELS.filter((m) => m !== preferredModel.trim())]
    : GEMINI_FALLBACK_MODELS;

  let lastError = 'Không gọi được Gemini API.';
  const parts: any[] = [
    ...frames.map((f) => ({
      inlineData: {
        mimeType: f.mimeType,
        data: f.base64,
      },
    })),
    { text: prompt },
  ];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.35,
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
    } catch (netErr) {
      throw new Error(`Lỗi mạng khi kết nối Gemini API: ${(netErr as Error).message}`);
    }

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
      const blockReason = data?.promptFeedback?.blockReason;
      throw new Error(blockReason ? `Gemini từ chối trả lời (${blockReason}).` : 'Gemini trả về rỗng.');
    }

    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {
      // ignore
    }

    lastError = `Gemini (${model}) lỗi ${res.status}${detail ? `: ${detail}` : ''}`;
    if (res.status !== 404 && res.status !== 429) {
      throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

async function callLLM(prompt: string, expectJson = false, frames: ExtractedFrame[] = []): Promise<string> {
  const settings = loadAISettings();
  const key = settings.apiKey.trim();
  if (!key) {
    throw new Error('Chưa có API Key. Vào Cài đặt để dán Gemini hoặc OpenAI API Key.');
  }

  if (settings.provider === 'gemini') {
    return callGemini(key, prompt, settings.model, expectJson, frames);
  }

  const userContent: any =
    frames.length > 0
      ? [
          { type: 'text', text: prompt },
          ...frames.map((f) => ({
            type: 'image_url',
            image_url: { url: f.dataUrl, detail: 'low' },
          })),
        ]
      : prompt;

  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: settings.model?.trim() || 'gpt-4o-mini',
        temperature: 0.35,
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          {
            role: 'system',
            content:
              'Bạn là chuyên gia phân tích thị trường Mobile Game. Trả lời bằng tiếng Việt súc tích, thực chiến.',
          },
          { role: 'user', content: userContent },
        ],
      }),
    });
  } catch (netErr) {
    throw new Error(`Lỗi mạng khi kết nối OpenAI API: ${(netErr as Error).message}`);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {
      // ignore
    }
    throw new Error(`OpenAI lỗi ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || 'Không nhận được phản hồi từ OpenAI.';
}

function parseStructuredResponse(
  raw: string,
  fallbackTitle: string,
  fallbackSubtitle?: string
): StructuredAIAnalysis {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.sections)) {
      return {
        title: parsed.title || fallbackTitle,
        subtitle: fallbackSubtitle,
        verdict: parsed.verdict || '',
        badge: parsed.badge || undefined,
        sections: parsed.sections
          .filter((s: any) => s && s.heading && Array.isArray(s.bullets))
          .map((s: any) => ({
            heading: String(s.heading),
            tone: ['cyan', 'emerald', 'amber', 'rose'].includes(s.tone) ? s.tone : 'cyan',
            bullets: s.bullets.map((b: any) => String(b)).filter(Boolean),
          })),
        actionIdea:
          parsed.actionIdea?.title && parsed.actionIdea?.description
            ? {
                title: String(parsed.actionIdea.title),
                description: String(parsed.actionIdea.description),
              }
            : undefined,
      };
    }
  } catch {
    // Fallback to clean bullet parsing if raw text returned
  }

  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

  return {
    title: fallbackTitle,
    subtitle: fallbackSubtitle,
    verdict: lines[0] || cleaned,
    sections: [
      {
        heading: 'Chi tiết phân tích',
        tone: 'cyan',
        bullets: lines.slice(1).length > 0 ? lines.slice(1) : [cleaned],
      },
    ],
  };
}

export async function testAIConnection(): Promise<string> {
  return callLLM('Trả lời đúng 1 câu ngắn bằng tiếng Việt: "Kết nối AI thành công!"', false);
}

const JSON_SCHEMA_HINT = `Trả về DUY NHẤT JSON hợp lệ (không thêm markdown) theo đúng cấu trúc:
{
  "verdict": "1-2 câu kết luận sắc bén nhất",
  "badge": "Nhãn đánh giá ngắn (vd: Khả thi: Cao / Cơ hội: Rất tốt)",
  "sections": [
    { "heading": "Tên mục ngắn", "tone": "cyan|emerald|amber|rose", "bullets": ["ý 1 ngắn gọn", "ý 2 ngắn gọn"] }
  ],
  "actionIdea": { "title": "Tên ý tưởng/hành động cụ thể", "description": "Mô tả 2-3 câu cách làm thực chiến" }
}`;

export async function analyzeGameWithAI(game: EnrichedGame): Promise<StructuredAIAnalysis> {
  const prompt = `Phân tích Mobile Game sau cho studio đang tìm cơ hội học hỏi hoặc cạnh tranh:
- Tên: ${game.title} (${game.platform.toUpperCase()} • ${game.country.toUpperCase()})
- Thể loại: ${game.genre} | Studio: ${game.developer} (${game.metrics.isBigPublisher ? 'Big Publisher' : 'Indie/Mid-size'})
- Phát hành: ${game.released ?? 'Không rõ'} (${game.metrics.daysSinceRelease ?? '?'} ngày tuổi)
- Rating: ${game.score}★ (${game.ratings.toLocaleString()} ratings, tốc độ +${game.metrics.ratingVelocity}/ngày)
- Ước tính: ~${game.metrics.estDailyDownloads.toLocaleString()} tải/ngày | ~$${game.metrics.estDailyRevenue.toLocaleString()}/ngày
- Kiếm tiền: ${game.free ? 'Free' : `$${game.price}`} | IAP: ${game.offersIAP ? game.iapRange || 'Có' : 'Không'} | Ads: ${game.adSupported ? 'Có' : 'Không'}
- Phàn nàn review: ${(game.sampleComplaints ?? []).join(' | ') || 'Chưa có'}

Tạo đúng 4 sections trong JSON:
1. "Core Hook & Điểm mạnh" (tone: "cyan", 2-3 bullets)
2. "Điểm yếu / Lỗ hổng" (tone: "rose", 2-3 bullets)
3. "Monetization & Tăng trưởng" (tone: "emerald", 2 bullets)
4. "Khả thi cho Team nhỏ" (tone: "amber", 2 bullets)
Và 1 "actionIdea" đề xuất hướng làm phiên bản khác biệt.
${JSON_SCHEMA_HINT}`;

  const raw = await callLLM(prompt, true);
  return parseStructuredResponse(raw, game.title, `${game.genre} • ${game.platform.toUpperCase()} • ${game.developer}`);
}

export async function analyzeNicheWithAI(
  niche: NicheMetrics,
  topGames: EnrichedGame[]
): Promise<StructuredAIAnalysis> {
  const prompt = `Phân tích ngách Mobile Game sau để tìm cơ hội sản phẩm mới:
- Ngách: ${niche.name} (${niche.category})
- Opportunity: ${niche.opportunityScore}/100 | Demand: ${niche.demandScore}/100 | Competition: ${niche.competitionScore}/100
- Newcomer <90d: ${niche.newcomerRate}% | Indie: ${niche.indieRatio}% | Rating TB: ${niche.avgRating}★ (Quality Gap: ${niche.qualityGapScore})
- Từ khóa: ${niche.emergingKeywords.join(', ') || niche.keywords.join(', ')}
- Top games: ${topGames.slice(0, 5).map((g) => `${g.title} (${g.score}★, ~${g.metrics.estDailyDownloads}/d)`).join('; ')}
- Phàn nàn người chơi: ${niche.sampleComplaints.join(' | ') || 'Chưa có'}

Tạo đúng 4 sections trong JSON:
1. "Tiềm năng 3-6 tháng tới" (tone: "cyan", 2-3 bullets)
2. "Pain-point của người chơi" (tone: "rose", 2-3 bullets)
3. "Góc đánh khác biệt (Differentiation)" (tone: "emerald", 2-3 bullets)
4. "Chiến lược Monetization & UA" (tone: "amber", 2 bullets)
Và 1 "actionIdea" là 1 concept game cụ thể (Core Loop + Meta + Theme).
${JSON_SCHEMA_HINT}`;

  const raw = await callLLM(prompt, true);
  return parseStructuredResponse(
    raw,
    niche.name,
    `Opportunity ${niche.opportunityScore}/100 • Demand ${niche.demandScore} • Comp ${niche.competitionScore}`
  );
}

export async function analyzeTrendsWithAI(trends: TrendRadarDataset): Promise<StructuredAIAnalysis> {
  const prompt = `Tổng hợp tín hiệu xu hướng Mobile Game ngày ${trends.date} từ MXH, Search & WeChat/Trung Quốc:
- Top từ khóa spike: ${trends.keywordSpikes.slice(0, 8).map((k) => `${k.keyword} (${k.spikeScore})`).join(', ')}
- Tin WeChat Mini-Game / Trung Quốc: ${trends.wechatChinaSignals.slice(0, 6).map((s) => s.title).join(' | ')}
- Tin Viral MXH / Indie: ${trends.socialViralSignals.slice(0, 6).map((s) => s.title).join(' | ')}
- Gợi ý tìm kiếm (YouTube/CH Play): ${trends.searchSuggestions.slice(0, 12).map((s) => s.term).join(', ')}

Tạo đúng 3 sections trong JSON:
1. "Mechanic đang có Spike nhu cầu" (tone: "cyan", 3 bullets)
2. "Tín hiệu WeChat / Trung Quốc → Global" (tone: "emerald", 2-3 bullets)
3. "Cảnh báo & Góc cần theo dõi" (tone: "amber", 2 bullets)
Và 1 "actionIdea" là 1 ý tưởng prototype nhanh để test trong tuần này.
${JSON_SCHEMA_HINT}`;

  const raw = await callLLM(prompt, true);
  return parseStructuredResponse(raw, `Tổng hợp Radar Xu Hướng (${trends.date})`, 'WeChat • YouTube • CH Play • MXH');
}

export async function analyzeMediaForSimilarGames(
  frames: ExtractedFrame[],
  availableNiches: Array<{ id: string; name: string }>,
  userNote?: string
): Promise<VisualFingerprint> {
  const nicheList = availableNiches.map((n) => `${n.id} (${n.name})`).join(', ');
  const prompt = `Bạn là chuyên gia phân tích Mobile Game. Hãy quan sát các hình ảnh/khung hình gameplay hoặc ảnh store đính kèm để phân tích chính xác thể loại, cơ chế chơi, phong cách đồ họa và tìm các Mobile Game tương đồng trên Google Play / App Store.
${userNote?.trim() ? `Ghi chú thêm của người dùng: "${userNote.trim()}"` : ''}
Danh sách micro-niche trong hệ thống: ${nicheList}

Trả về DUY NHẤT JSON hợp lệ (không thêm markdown) theo đúng cấu trúc:
{
  "detectedGenre": "Thể loại chính bằng tiếng Anh chuẩn store (vd: Puzzle, Casual, Simulation, Strategy, Action, Role Playing, Arcade, Card, Word)",
  "coreMechanic": "Mô tả ngắn gọn core loop/mechanic (tiếng Việt, 1 câu)",
  "artStyle": "Phong cách art (vd: 3D Clay/Toy Glossy, 2D Flat Cartoon, Isometric Low-Poly...)",
  "theme": "Chủ đề/bối cảnh (vd: Siêu thị, Sắp xếp đồ đạc, Trái cây, Trung cổ...)",
  "cameraView": "Góc nhìn (vd: Top-down 2D, Front-view Shelf, Isometric 3D...)",
  "uiClues": ["3-5 chi tiết UI/HUD nhận thấy như Move counter, Tray slots, Boosters..."],
  "searchKeywords": ["6-10 từ khóa tiếng Anh chuẩn để tìm game tương tự trên Store"],
  "possibleReferenceTitles": ["4-8 tên game mobile nổi tiếng có gameplay/hình ảnh giống nhất"],
  "matchedNicheIds": ["1-3 niche id khớp nhất từ danh sách hệ thống ở trên"],
  "summary": "Nhận định nhanh 2 câu về loại game này và đối thủ trực tiếp"
}`;

  const raw = await callLLM(prompt, true, frames);
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  return {
    detectedGenre: String(parsed.detectedGenre || 'Games'),
    coreMechanic: String(parsed.coreMechanic || ''),
    artStyle: String(parsed.artStyle || ''),
    theme: String(parsed.theme || ''),
    cameraView: String(parsed.cameraView || ''),
    uiClues: Array.isArray(parsed.uiClues) ? parsed.uiClues.map(String) : [],
    searchKeywords: Array.isArray(parsed.searchKeywords) ? parsed.searchKeywords.map(String) : [],
    possibleReferenceTitles: Array.isArray(parsed.possibleReferenceTitles)
      ? parsed.possibleReferenceTitles.map(String)
      : [],
    matchedNicheIds: Array.isArray(parsed.matchedNicheIds) ? parsed.matchedNicheIds.map(String) : [],
    summary: String(parsed.summary || ''),
  };
}
