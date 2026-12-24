import type { CountryCode, CrawlerConfig, ProviderHealthRecord, RawGameData } from '../types.ts';
import { fetchWithRetry, ProviderRunTracker, sleep } from './base.ts';

/**
 * Official Apple Marketing Tools RSS JSON API
 * Docs: https://rss.marketingtools.apple.com/
 * Completely free, official JSON feeds for iOS Top Free & Top Paid charts,
 * enriched via Apple's official iTunes Lookup API for release date, ratings, price, and sub-genre.
 */
export async function crawlAppleRss(
  countries: CountryCode[],
  config: CrawlerConfig,
  quick: boolean
): Promise<{ games: RawGameData[]; health: ProviderHealthRecord }> {
  const tracker = new ProviderRunTracker('apple-rss', 'Apple Marketing Tools RSS', 'store_chart', true);
  // Apple's apps/top-free feed mixes all app categories, so always fetch 50 (single JSON call) to capture enough games
  const limit = 50;
  const gamesMap = new Map<string, RawGameData>();

  for (const country of countries) {
    const feeds: Array<{ slug: 'top-free' | 'top-paid'; field: 'topFree' | 'topPaid' }> = [
      { slug: 'top-free', field: 'topFree' },
      { slug: 'top-paid', field: 'topPaid' },
    ];

    const idsForLookup = new Set<string>();

    for (const feed of feeds) {
      const url = `https://rss.marketingtools.apple.com/api/v2/${country.toLowerCase()}/apps/${feed.slug}/${limit}/apps.json`;
      tracker.requestsMade++;
      try {
        const res = await fetchWithRetry(url, { timeoutMs: 12000, maxRetries: 1 });
        if (!res.ok) {
          tracker.addError(`${country}:${feed.slug} HTTP ${res.status}`);
          continue;
        }
        const json: any = await res.json();
        const results: any[] = json?.feed?.results ?? [];

        let gameRank = 0;
        for (const item of results) {
          const genres: Array<{ genreId?: string; name?: string }> = Array.isArray(item.genres)
            ? item.genres
            : [];
          const isGame = genres.some(
            (g) => g.genreId === '6014' || String(g.name || '').toLowerCase() === 'games'
          );
          if (!isGame) continue;

          gameRank++;
          const storeId = String(item.id || '');
          if (!storeId) continue;
          idsForLookup.add(storeId);

          const key = `ios:${country}:${storeId}`;
          const existing = gamesMap.get(key);
          if (existing) {
            existing.chartRanks[feed.field] = Math.min(
              existing.chartRanks[feed.field] ?? gameRank,
              gameRank
            );
            continue;
          }

          const subGenre =
            genres.find((g) => g.genreId !== '6014' && String(g.name || '').toLowerCase() !== 'games')?.name ||
            'Games';

          gamesMap.set(key, {
            id: key,
            storeId,
            platform: 'ios',
            country,
            title: item.name || storeId,
            developer: item.artistName || 'Unknown',
            icon: item.artworkUrl100 || '',
            url: item.url || `https://apps.apple.com/${country}/app/id${storeId}`,
            genre: subGenre,
            genreId: '6014',
            score: 0,
            ratings: 0,
            reviews: 0,
            price: 0,
            free: feed.field === 'topFree',
            offersIAP: feed.field === 'topFree',
            adSupported: feed.field === 'topFree',
            released: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 10) : undefined,
            screenshots: [],
            chartRanks: { [feed.field]: gameRank },
            sources: ['apple-rss'],
            matchedNiches: [],
          });
        }
        console.log(`  [AppleRSS:${country}] ${feed.slug}: ${gameRank} games`);
      } catch (err) {
        tracker.addError(`${country}:${feed.slug} ${(err as Error).message}`);
      }
      await sleep(150);
    }

    // Batch lookup via official iTunes Lookup API (up to 50 IDs per single HTTP call!)
    const idList = Array.from(idsForLookup);
    for (let i = 0; i < idList.length; i += 50) {
      const batch = idList.slice(i, i + 50);
      const lookupUrl = `https://itunes.apple.com/lookup?id=${batch.join(',')}&country=${country.toLowerCase()}`;
      tracker.requestsMade++;
      try {
        const res = await fetchWithRetry(lookupUrl, { timeoutMs: 12000, maxRetries: 1 });
        if (!res.ok) continue;
        const json: any = await res.json();
        const items: any[] = json?.results ?? [];

        for (const detail of items) {
          const storeId = String(detail.trackId || '');
          const key = `ios:${country}:${storeId}`;
          const game = gamesMap.get(key);
          if (!game) continue;

          game.score = typeof detail.averageUserRating === 'number'
            ? Number(detail.averageUserRating.toFixed(2))
            : game.score;
          game.ratings = typeof detail.userRatingCount === 'number' ? detail.userRatingCount : game.ratings;
          game.reviews = game.ratings;
          game.price = typeof detail.price === 'number' ? detail.price : game.price;
          game.free = game.price === 0;
          if (typeof detail.releaseDate === 'string') {
            game.released = detail.releaseDate.slice(0, 10);
          }
          if (typeof detail.currentVersionReleaseDate === 'string') {
            game.updated = detail.currentVersionReleaseDate.slice(0, 10);
          }
          if (typeof detail.description === 'string') {
            game.summary = detail.description.slice(0, 220);
            game.description = detail.description.slice(0, 600);
          }
          if (Array.isArray(detail.screenshotUrls) && detail.screenshotUrls.length > 0) {
            game.screenshots = detail.screenshotUrls.slice(0, 4);
          }
          if (Array.isArray(detail.genres)) {
            const sub = detail.genres.find((g: string) => g.toLowerCase() !== 'games');
            if (sub) game.genre = sub;
          }
        }
      } catch (err) {
        tracker.addError(`lookup:${country} ${(err as Error).message}`);
      }
      await sleep(150);
    }
  }

  const games = Array.from(gamesMap.values());
  tracker.recordsCollected = games.length;
  return {
    games,
    health: tracker.finish('Official JSON RSS + iTunes Lookup'),
  };
}
