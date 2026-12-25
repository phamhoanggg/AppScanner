import type { CrawlerConfig, ProviderHealthRecord, TrendSignalItem } from '../types.ts';
import { fetchWithRetry, ProviderRunTracker } from './base.ts';

/**
 * Official Twitch Helix API Connector (Free developer account).
 * Enabled automatically when `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` env vars are set.
 * Tracks top games by live streamer/viewer momentum to catch breakout titles early.
 */
export async function crawlTwitchApi(
  config: CrawlerConfig,
  quick: boolean
): Promise<{ signals: TrendSignalItem[]; health: ProviderHealthRecord }> {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    const disabled = new ProviderRunTracker('twitch-api', 'Twitch Helix API', 'social_search', false);
    return {
      signals: [],
      health: disabled.finish('Chưa cấu hình TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET'),
    };
  }

  const tracker = new ProviderRunTracker('twitch-api', 'Twitch Helix API', 'social_search', true);

  // 1. Obtain App Access Token
  tracker.requestsMade++;
  let accessToken = '';
  try {
    const tokenRes = await fetchWithRetry(
      `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(
        clientId
      )}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
      { method: 'POST', timeoutMs: 12000, maxRetries: 1 }
    );
    if (!tokenRes.ok) {
      tracker.addError(`OAuth HTTP ${tokenRes.status}`);
      return { signals: [], health: tracker.finish('Lỗi xác thực Twitch OAuth') };
    }
    const tokenJson: any = await tokenRes.json();
    accessToken = tokenJson?.access_token || '';
  } catch (err) {
    tracker.addError((err as Error).message);
    return { signals: [], health: tracker.finish() };
  }

  if (!accessToken) {
    tracker.addError('Empty access_token');
    return { signals: [], health: tracker.finish() };
  }

  // 2. Fetch Top Games
  const signals: TrendSignalItem[] = [];
  const limit = quick ? 10 : 20;
  tracker.requestsMade++;
  try {
    const res = await fetchWithRetry(`https://api.twitch.tv/helix/games/top?first=${limit}`, {
      headers: {
        'Client-Id': clientId,
        Authorization: `Bearer ${accessToken}`,
      },
      timeoutMs: 12000,
      maxRetries: 1,
    });
    if (!res.ok) {
      tracker.addError(`games/top HTTP ${res.status}`);
      return { signals: [], health: tracker.finish() };
    }
    const json: any = await res.json();
    const games: any[] = json?.data ?? [];
    const today = new Date().toISOString().slice(0, 10);

    for (const g of games) {
      const name = String(g.name || '');
      if (!name || /just chatting|irl|music|sports|pools|special events/i.test(name)) continue;

      const lower = name.toLowerCase();
      const matchedNicheIds = config.microNiches
        .filter((n) => n.keywords.some((kw) => lower.includes(kw.toLowerCase())))
        .map((n) => n.id);

      signals.push({
        id: `twitch:${g.id}`,
        title: `${name} — Top Streamed on Twitch`,
        link: `https://www.twitch.tv/directory/category/${encodeURIComponent(name.toLowerCase().replace(/\s+/g, '-'))}`,
        sourceName: 'Twitch • Top Games',
        sourceType: 'twitch_api',
        publishedAt: today,
        tags: ['Twitch Live', 'Streamer Trend'],
        matchedNicheIds,
      });
    }
    console.log(`  [TwitchAPI] Collected ${signals.length} top streamed games.`);
  } catch (err) {
    tracker.addError((err as Error).message);
  }

  tracker.recordsCollected = signals.length;
  return {
    signals,
    health: tracker.finish('Top Live Streamed Games'),
  };
}
