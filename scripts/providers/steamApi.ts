import type { CrawlerConfig, ProviderHealthRecord, TrendSignalItem } from '../types.ts';
import { fetchWithRetry, ProviderRunTracker } from './base.ts';

/**
 * Official Steam Store Public API (Zero API key required, free).
 * Tracks Steam New & Trending + Top Sellers to spot viral indie mechanics early
 * before they get adapted to mobile (e.g., Vampire Survivors, Balatro, Supermarket Simulator).
 */
export async function crawlSteamApi(
  config: CrawlerConfig,
  quick: boolean
): Promise<{ signals: TrendSignalItem[]; health: ProviderHealthRecord }> {
  const tracker = new ProviderRunTracker('steam-api', 'Steam New & Trending API', 'social_search', true);
  const url = 'https://store.steampowered.com/api/featuredcategories?cc=us&l=en';
  const signals: TrendSignalItem[] = [];
  const seen = new Set<string>();

  tracker.requestsMade++;
  try {
    const res = await fetchWithRetry(url, { timeoutMs: 12000, maxRetries: 1 });
    if (!res.ok) {
      tracker.addError(`HTTP ${res.status}`);
      return { signals: [], health: tracker.finish('Steam Store API') };
    }

    const json: any = await res.json();
    const buckets: Array<{ key: string; label: string; limit: number }> = [
      { key: 'new_releases', label: 'Steam New & Trending', limit: quick ? 6 : 12 },
      { key: 'top_sellers', label: 'Steam Top Sellers', limit: quick ? 5 : 10 },
    ];

    const today = new Date().toISOString().slice(0, 10);

    for (const bucket of buckets) {
      const items: any[] = json?.[bucket.key]?.items ?? [];
      for (const item of items.slice(0, bucket.limit)) {
        const appId = String(item.id || '');
        if (!appId || seen.has(appId)) continue;
        seen.add(appId);

        const title = String(item.name || appId).trim();
        const lower = title.toLowerCase();
        const matchedNicheIds = config.microNiches
          .filter((n) => n.keywords.some((kw) => lower.includes(kw.toLowerCase())))
          .map((n) => n.id);

        const priceUsd = typeof item.final_price === 'number' ? item.final_price / 100 : 0;
        const tags = [bucket.label, priceUsd === 0 ? 'Free-to-Play' : `$${priceUsd.toFixed(2)}`];
        if (item.discount_percent && item.discount_percent > 0) {
          tags.push(`-${item.discount_percent}%`);
        }

        signals.push({
          id: `steam:${appId}`,
          title,
          link: `https://store.steampowered.com/app/${appId}`,
          sourceName: `Steam • ${bucket.key === 'new_releases' ? 'New & Trending' : 'Top Sellers'}`,
          sourceType: 'steam_indie',
          publishedAt: today,
          tags,
          matchedNicheIds,
        });
      }
    }
    console.log(`  [SteamAPI] Collected ${signals.length} trending Steam titles.`);
  } catch (err) {
    tracker.addError((err as Error).message);
  }

  tracker.recordsCollected = signals.length;
  return {
    signals,
    health: tracker.finish('Public Store API (New Releases & Top Sellers)'),
  };
}
