import type { CrawlerConfig, ProviderHealthRecord, TrendSignalItem } from '../types.ts';
import { fetchWithRetry, ProviderRunTracker } from './base.ts';

/**
 * Official YouTube Data API v3 Connector (Free tier: 10,000 units/day).
 * Enabled automatically when `YOUTUBE_API_KEY` env var is set.
 * Finds newly published (last 7 days) high-view mobile game videos to detect viral creator spikes.
 */
export async function crawlYouTubeApi(
  config: CrawlerConfig,
  quick: boolean
): Promise<{ signals: TrendSignalItem[]; health: ProviderHealthRecord }> {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    const disabled = new ProviderRunTracker('youtube-api', 'YouTube Data API v3', 'social_search', false);
    return {
      signals: [],
      health: disabled.finish('Chưa cấu hình YOUTUBE_API_KEY (miễn phí trên Google Cloud)'),
    };
  }

  const tracker = new ProviderRunTracker('youtube-api', 'YouTube Data API v3', 'social_search', true);
  const queries = quick
    ? ['new mobile game 2026', 'best puzzle mobile game']
    : ['new mobile game 2026', 'viral mobile game', 'new android ios game', 'hybridcasual game'];

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const videoMetaMap = new Map<
    string,
    { title: string; channelTitle: string; publishedAt: string }
  >();

  for (const q of queries) {
    const searchUrl =
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=viewCount` +
      `&videoCategoryId=20&maxResults=8&publishedAfter=${encodeURIComponent(sevenDaysAgo)}` +
      `&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`;

    tracker.requestsMade++;
    try {
      const res = await fetchWithRetry(searchUrl, { timeoutMs: 12000, maxRetries: 1 });
      if (!res.ok) {
        tracker.addError(`search "${q}" HTTP ${res.status}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }
      const data: any = await res.json();
      for (const item of data?.items ?? []) {
        const videoId = item?.id?.videoId;
        if (!videoId || videoMetaMap.has(videoId)) continue;
        videoMetaMap.set(videoId, {
          title: item?.snippet?.title || videoId,
          channelTitle: item?.snippet?.channelTitle || 'YouTube',
          publishedAt: String(item?.snippet?.publishedAt || '').slice(0, 10),
        });
      }
    } catch (err) {
      tracker.addError((err as Error).message);
    }
  }

  const signals: TrendSignalItem[] = [];
  const videoIds = Array.from(videoMetaMap.keys()).slice(0, 30);

  if (videoIds.length > 0) {
    const statsUrl =
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${videoIds.join(',')}` +
      `&key=${encodeURIComponent(apiKey)}`;
    tracker.requestsMade++;

    const statsMap = new Map<string, { views: number; comments: number }>();
    try {
      const res = await fetchWithRetry(statsUrl, { timeoutMs: 12000, maxRetries: 1 });
      if (res.ok) {
        const data: any = await res.json();
        for (const item of data?.items ?? []) {
          statsMap.set(item.id, {
            views: Number(item?.statistics?.viewCount || 0),
            comments: Number(item?.statistics?.commentCount || 0),
          });
        }
      }
    } catch (err) {
      tracker.addError((err as Error).message);
    }

    for (const [videoId, meta] of videoMetaMap.entries()) {
      const stats = statsMap.get(videoId);
      const lower = meta.title.toLowerCase();
      const matchedNicheIds = config.microNiches
        .filter((n) => n.keywords.some((kw) => lower.includes(kw.toLowerCase())))
        .map((n) => n.id);

      signals.push({
        id: `yt:${videoId}`,
        title: meta.title,
        link: `https://www.youtube.com/watch?v=${videoId}`,
        sourceName: `YouTube • ${meta.channelTitle}`,
        sourceType: 'youtube_api',
        publishedAt: meta.publishedAt || new Date().toISOString().slice(0, 10),
        tags: ['YouTube Viral', ...(stats && stats.views >= 50000 ? ['50K+ Views'] : [])],
        matchedNicheIds,
        engagement: stats ? { views: stats.views, comments: stats.comments } : undefined,
      });
    }

    signals.sort((a, b) => (b.engagement?.views ?? 0) - (a.engagement?.views ?? 0));
  }

  tracker.recordsCollected = signals.length;
  console.log(`  [YouTubeAPI] Collected ${signals.length} viral mobile game videos.`);
  return {
    signals,
    health: tracker.finish('7-day high-view gaming videos'),
  };
}
