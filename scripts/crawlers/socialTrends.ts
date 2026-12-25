import gplayRaw from 'google-play-scraper';
import type {
  CrawlerConfig,
  KeywordSpike,
  SearchSuggestionItem,
  TrendRadarDataset,
  TrendSignalItem,
  TrendSourceType,
} from '../types.ts';

const gplay: any = gplayRaw;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MECHANIC_KEYWORDS: Array<{ term: string; aliases: string[] }> = [
  { term: 'WeChat Mini-Game', aliases: ['wechat', '微信小游戏', '小游戏', 'minigame', 'mini-game'] },
  { term: 'Screw / Bolt', aliases: ['screw', 'bolt', 'nut', '螺丝'] },
  { term: 'Sort Puzzle', aliases: ['sort', 'hexa', 'water sort', 'goods sort', '整理', '消除'] },
  { term: 'Bus / Traffic Jam', aliases: ['bus jam', 'traffic', 'parking jam', 'car jam'] },
  { term: 'Merge', aliases: ['merge', '合成'] },
  { term: 'Idle / Tycoon', aliases: ['idle', 'tycoon', '放置', '挂机', 'simulator'] },
  { term: 'Roguelike / TD', aliases: ['roguelike', 'tower defense', 'survivor', '肉鸽', '塔防'] },
  { term: 'Cozy / ASMR', aliases: ['cozy', 'asmr', 'tidy', 'relaxing', 'unpacking', '解压'] },
  { term: 'Hybridcasual', aliases: ['hybridcasual', 'hybrid-casual', '混合休闲'] },
  { term: '4X / SLG', aliases: ['slg', '4x', 'whiteout', 'last war', 'kingshot'] },
  { term: 'Card / Deckbuilder', aliases: ['balatro', 'deckbuilder', 'card', 'solitaire', '卡牌'] },
  { term: 'Block Puzzle', aliases: ['block blast', 'block puzzle', 'tetris'] },
  { term: 'Gacha / RPG', aliases: ['gacha', 'rpg', 'mmorpg', '二次元', 'capybara'] },
  { term: 'TikTok Viral', aliases: ['tiktok', 'viral', 'douyin', '抖音'] },
];

function decodeXml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(
  xml: string,
  sourceName: string,
  sourceType: TrendSourceType,
  config: CrawlerConfig,
  limit = 15
): TrendSignalItem[] {
  const items: TrendSignalItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const title = titleMatch ? decodeXml(titleMatch[1]) : '';
    const link = linkMatch ? decodeXml(linkMatch[1]) : '';
    if (!title || !link) continue;

    let publishedAt = new Date().toISOString().slice(0, 10);
    if (dateMatch) {
      const d = new Date(decodeXml(dateMatch[1]));
      if (!Number.isNaN(d.getTime())) publishedAt = d.toISOString().slice(0, 10);
    }

    const lower = title.toLowerCase();
    const tags: string[] = [];
    for (const mk of MECHANIC_KEYWORDS) {
      if (mk.aliases.some((a) => lower.includes(a))) {
        tags.push(mk.term);
      }
    }

    const matchedNicheIds = config.microNiches
      .filter((n) => n.keywords.some((kw) => lower.includes(kw.toLowerCase())))
      .map((n) => n.id);

    items.push({
      id: `${sourceType}:${items.length}:${title.slice(0, 32)}`,
      title,
      link,
      sourceName,
      sourceType,
      publishedAt,
      tags: tags.slice(0, 4),
      matchedNicheIds,
    });
  }

  return items;
}

async function fetchTextSafe(url: string, timeoutMs = 12000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/xml,text/xml,application/json,*/*' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAutocomplete(
  seed: string,
  channel: 'youtube' | 'google'
): Promise<string[]> {
  const dsParam = channel === 'youtube' ? '&ds=yt' : '';
  const url = `https://suggestqueries.google.com/complete/search?client=firefox${dsParam}&q=${encodeURIComponent(seed)}`;
  const text = await fetchTextSafe(url, 8000);
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed?.[1]) ? parsed[1].filter((x: unknown) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function crawlSocialTrends(
  today: string,
  config: CrawlerConfig,
  previousTrends: TrendRadarDataset | null,
  quick: boolean
): Promise<TrendRadarDataset> {
  console.log('\n-> Crawling Social, Search & WeChat/China Trend Radar...');

  const prevSuggestionSet = new Set(
    (previousTrends?.searchSuggestions ?? []).map((s) => `${s.channel}:${s.term.toLowerCase()}`)
  );
  const prevKeywordSet = new Set(
    (previousTrends?.keywordSpikes ?? []).map((k) => k.keyword.toLowerCase())
  );

  // 1. RSS Feeds (WeChat/China + Viral MXH + Indie Radar + Google Trends)
  const feedConfigs: Array<{
    name: string;
    type: TrendSourceType;
    url: string;
    limit: number;
    filterGameOnly?: boolean;
  }> = [
    {
      name: 'GameLook (CN/WeChat)',
      type: 'wechat_china',
      url: 'http://www.gamelook.com.cn/feed',
      limit: quick ? 10 : 18,
    },
    {
      name: 'Google News • WeChat Mini-Game',
      type: 'wechat_china',
      url: 'https://news.google.com/rss/search?q=%22wechat+mini+game%22+OR+%22%E5%BE%AE%E4%BF%A1%E5%B0%8F%E6%B8%B8%E6%88%8F%22&hl=en-US&gl=US&ceid=US:en',
      limit: quick ? 8 : 15,
    },
    {
      name: 'Google News • Viral/TikTok Mobile',
      type: 'social_viral',
      url: 'https://news.google.com/rss/search?q=%22mobile+game%22+(trending+OR+viral+OR+tiktok+OR+breakout+OR+hybridcasual)&hl=en-US&gl=US&ceid=US:en',
      limit: quick ? 10 : 18,
    },
    {
      name: 'MobileGamer.biz',
      type: 'social_viral',
      url: 'https://mobilegamer.biz/feed/',
      limit: quick ? 8 : 12,
    },
    {
      name: 'Deconstructor of Fun',
      type: 'industry_deep_dive',
      url: 'https://www.deconstructoroffun.com/blog?format=rss',
      limit: quick ? 5 : 8,
    },
    {
      name: 'Naavik Digest',
      type: 'industry_deep_dive',
      url: 'https://naavik.co/feed/',
      limit: quick ? 5 : 8,
    },
    {
      name: 'GameRefinery Blog',
      type: 'industry_deep_dive',
      url: 'https://www.gamerefinery.com/feed/',
      limit: quick ? 5 : 8,
    },
    {
      name: 'itch.io Top Indie',
      type: 'indie_radar',
      url: 'https://itch.io/games/top-sellers.xml',
      limit: quick ? 8 : 14,
    },
    {
      name: 'Google Trends (US)',
      type: 'google_trends',
      url: 'https://trends.google.com/trending/rss?geo=US',
      limit: 20,
      filterGameOnly: true,
    },
  ];

  const feedResults = await Promise.all(
    feedConfigs.map(async (fc) => {
      const xml = await fetchTextSafe(fc.url);
      if (!xml) {
        console.warn(`  [Trends] Skipped ${fc.name}`);
        return [] as TrendSignalItem[];
      }
      let items = parseRssItems(xml, fc.name, fc.type, config, fc.limit);
      if (fc.filterGameOnly) {
        items = items.filter((it) => {
          const lower = it.title.toLowerCase();
          return (
            it.tags.length > 0 ||
            it.matchedNicheIds.length > 0 ||
            /(game|roblox|minecraft|fortnite|steam|nintendo|pokemon|gacha|puzzle|arcade)/i.test(lower)
          );
        });
      }
      console.log(`  [Trends] ${fc.name}: ${items.length} signals`);
      return items;
    })
  );

  const allSignals = feedResults.flat();
  const wechatChinaSignals = allSignals.filter((s) => s.sourceType === 'wechat_china');
  const socialViralSignals = allSignals.filter((s) => s.sourceType !== 'wechat_china');

  // 2. Search Autocomplete Spikes (YouTube + Google + Google Play)
  const seeds = quick
    ? ['mobile game ', 'puzzle game ', 'idle game ', 'cozy game ']
    : [
        'mobile game ',
        'puzzle game ',
        'idle game ',
        'merge game ',
        'sort game ',
        'cozy game ',
        'roguelike mobile ',
        'game mobile hay ',
      ];

  const searchSuggestions: SearchSuggestionItem[] = [];
  const seenSug = new Set<string>();

  const addSuggestion = (term: string, seed: string, channel: 'youtube' | 'google' | 'google_play') => {
    const clean = term.trim();
    if (!clean) return;
    const key = `${channel}:${clean.toLowerCase()}`;
    if (seenSug.has(key)) return;
    seenSug.add(key);

    const matchedNiche = config.microNiches.find((n) =>
      n.keywords.some((kw) => clean.toLowerCase().includes(kw.toLowerCase()))
    );

    searchSuggestions.push({
      term: clean,
      seed: seed.trim(),
      channel,
      isNew: prevSuggestionSet.size > 0 && !prevSuggestionSet.has(key),
      matchedNicheId: matchedNiche?.id,
    });
  };

  for (const seed of seeds) {
    const [yt, gg] = await Promise.all([
      fetchAutocomplete(seed, 'youtube'),
      fetchAutocomplete(seed, 'google'),
    ]);
    yt.slice(0, 6).forEach((t) => addSuggestion(t, seed, 'youtube'));
    gg.slice(0, 6).forEach((t) => addSuggestion(t, seed, 'google'));

    try {
      const gpSug: string[] = await gplay.suggest({ term: seed.trim(), country: 'us', lang: 'en' });
      if (Array.isArray(gpSug)) {
        gpSug.slice(0, 5).forEach((t) => addSuggestion(t, seed, 'google_play'));
      }
    } catch {
      // Optional
    }
    await sleep(120);
  }
  console.log(`  [Trends] Search suggestions collected: ${searchSuggestions.length}`);

  // 3. Aggregate Keyword Spikes across all channels
  const spikeMap = new Map<
    string,
    { mentions: number; channels: Set<string>; matchedNicheId?: string }
  >();

  const recordKeyword = (kw: string, channel: string, matchedNicheId?: string) => {
    const entry = spikeMap.get(kw) ?? { mentions: 0, channels: new Set<string>(), matchedNicheId };
    entry.mentions += 1;
    entry.channels.add(channel);
    if (!entry.matchedNicheId && matchedNicheId) entry.matchedNicheId = matchedNicheId;
    spikeMap.set(kw, entry);
  };

  for (const sig of allSignals) {
    for (const tag of sig.tags) {
      recordKeyword(tag, sig.sourceType, sig.matchedNicheIds[0]);
    }
  }
  for (const sug of searchSuggestions) {
    const lower = sug.term.toLowerCase();
    for (const mk of MECHANIC_KEYWORDS) {
      if (mk.aliases.some((a) => lower.includes(a))) {
        recordKeyword(mk.term, sug.channel, sug.matchedNicheId);
      }
    }
  }

  const maxMentions = Math.max(1, ...Array.from(spikeMap.values()).map((v) => v.mentions));
  const keywordSpikes: KeywordSpike[] = Array.from(spikeMap.entries())
    .map(([keyword, data]) => {
      const channelBonus = Math.min(30, data.channels.size * 10);
      const mentionScore = Math.round((data.mentions / maxMentions) * 70);
      return {
        keyword,
        mentions: data.mentions,
        spikeScore: Math.min(100, mentionScore + channelBonus),
        channels: Array.from(data.channels),
        isNew: prevKeywordSet.size > 0 && !prevKeywordSet.has(keyword.toLowerCase()),
        matchedNicheId: data.matchedNicheId,
      };
    })
    .sort((a, b) => b.spikeScore - a.spikeScore)
    .slice(0, 14);

  const newSpikesCount =
    searchSuggestions.filter((s) => s.isNew).length + keywordSpikes.filter((k) => k.isNew).length;

  return {
    date: today,
    generatedAt: new Date().toISOString(),
    summary: {
      totalSignals: allSignals.length,
      wechatChinaCount: wechatChinaSignals.length,
      socialViralCount: socialViralSignals.length,
      searchSuggestionsCount: searchSuggestions.length,
      newSpikesCount,
    },
    keywordSpikes,
    searchSuggestions,
    wechatChinaSignals,
    socialViralSignals,
  };
}
