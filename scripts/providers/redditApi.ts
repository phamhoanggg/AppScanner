import type { CrawlerConfig, ProviderHealthRecord, TrendSignalItem } from '../types.ts';
import { fetchWithRetry, ProviderRunTracker, sleep } from './base.ts';

/**
 * Official Reddit OAuth API Connector (Free for personal research).
 * Enabled automatically when `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` env vars are set.
 * Tracks hot & rising threads across mobile gaming subreddits to capture unmet player demand.
 */
export async function crawlRedditApi(
  config: CrawlerConfig,
  quick: boolean
): Promise<{ signals: TrendSignalItem[]; health: ProviderHealthRecord }> {
  const clientId = process.env.REDDIT_CLIENT_ID?.trim();
  const clientSecret = process.env.REDDIT_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    const disabled = new ProviderRunTracker('reddit-api', 'Reddit Official OAuth API', 'social_search', false);
    return {
      signals: [],
      health: disabled.finish('Chưa cấu hình REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET'),
    };
  }

  const tracker = new ProviderRunTracker('reddit-api', 'Reddit Official OAuth API', 'social_search', true);
  const redditUA = 'script:appscanner-mobile-game-intel:v1.0 (by /u/appscanner_bot)';

  // 1. Obtain OAuth App-Only Access Token
  tracker.requestsMade++;
  let accessToken = '';
  try {
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenRes = await fetchWithRetry('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': redditUA,
      },
      body: 'grant_type=client_credentials',
      timeoutMs: 12000,
      maxRetries: 1,
    });

    if (!tokenRes.ok) {
      tracker.addError(`OAuth token HTTP ${tokenRes.status}`);
      return { signals: [], health: tracker.finish('Lỗi xác thực Reddit OAuth') };
    }
    const tokenJson: any = await tokenRes.json();
    accessToken = tokenJson?.access_token || '';
  } catch (err) {
    tracker.addError((err as Error).message);
    return { signals: [], health: tracker.finish('Không lấy được OAuth token') };
  }

  if (!accessToken) {
    tracker.addError('Empty access_token');
    return { signals: [], health: tracker.finish() };
  }

  // 2. Fetch hot/rising posts from mobile gaming subreddits
  const subreddits = quick
    ? ['iosgaming', 'AndroidGaming']
    : ['iosgaming', 'AndroidGaming', 'MobileGaming', 'incremental_games'];

  const signals: TrendSignalItem[] = [];
  const seen = new Set<string>();

  for (const sub of subreddits) {
    const url = `https://oauth.reddit.com/r/${sub}/hot?limit=12`;
    tracker.requestsMade++;
    try {
      const res = await fetchWithRetry(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': redditUA,
        },
        timeoutMs: 12000,
        maxRetries: 1,
      });

      if (!res.ok) {
        tracker.addError(`r/${sub} HTTP ${res.status}`);
        continue;
      }

      const data: any = await res.json();
      const children: any[] = data?.data?.children ?? [];
      for (const child of children) {
        const post = child?.data;
        if (!post || post.stickied || seen.has(post.id)) continue;
        seen.add(post.id);

        const title = String(post.title || '').trim();
        const score = Number(post.score || 0);
        const comments = Number(post.num_comments || 0);
        if (score < 10 && comments < 5) continue;

        const lower = title.toLowerCase();
        const isDemandRequest = /(looking for|recommend|any good|game like|suggestions|LF )/i.test(title);
        const matchedNicheIds = config.microNiches
          .filter((n) => n.keywords.some((kw) => lower.includes(kw.toLowerCase())))
          .map((n) => n.id);

        const tags: string[] = [`r/${sub}`];
        if (isDemandRequest) tags.push('User Request');
        if (score >= 100) tags.push('Hot Spike');

        const createdDate = post.created_utc
          ? new Date(post.created_utc * 1000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);

        signals.push({
          id: `reddit:${post.id}`,
          title,
          link: `https://www.reddit.com${post.permalink}`,
          sourceName: `Reddit • r/${sub}`,
          sourceType: 'reddit_api',
          publishedAt: createdDate,
          tags,
          matchedNicheIds,
          engagement: { upvotes: score, comments },
        });
      }
    } catch (err) {
      tracker.addError(`r/${sub} ${(err as Error).message}`);
    }
    await sleep(300);
  }

  signals.sort((a, b) => (b.engagement?.upvotes ?? 0) - (a.engagement?.upvotes ?? 0));
  tracker.recordsCollected = signals.length;
  console.log(`  [RedditAPI] Collected ${signals.length} mobile gaming discussions.`);
  return {
    signals,
    health: tracker.finish(`Subreddits: ${subreddits.join(', ')}`),
  };
}
