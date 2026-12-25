import store from 'app-store-scraper';
import type { CountryCode, CrawlerConfig, RawGameData } from '../types.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

function makeGameKey(country: CountryCode, id: string | number): string {
  return `ios:${country}:${String(id)}`;
}

export async function crawlAppStore(
  country: CountryCode,
  config: CrawlerConfig,
  quick: boolean
): Promise<RawGameData[]> {
  const chartLimit = quick ? config.quickChartLimit : config.chartLimit;
  const nicheLimit = quick ? config.quickNicheSearchLimit : config.nicheSearchLimit;
  const gamesMap = new Map<string, RawGameData>();

  const upsert = (
    item: any,
    chartType?: 'topFree' | 'topGrossing' | 'topPaid',
    rank?: number,
    requireGameCheck = false
  ) => {
    const storeId = item?.id ? String(item.id) : undefined;
    if (!storeId) return;

    const genres: string[] = Array.isArray(item.genres) ? item.genres : [];
    const primaryGenre = item.primaryGenre || genres[0] || 'Games';
    const isGame =
      primaryGenre.toLowerCase().includes('game') ||
      genres.some((g) => g.toLowerCase().includes('game')) ||
      item.primaryGenreId === 6014;
    if (!isGame && requireGameCheck) return;

    const key = makeGameKey(country, storeId);
    const existing = gamesMap.get(key);

    if (existing) {
      if (chartType && rank !== undefined) {
        existing.chartRanks[chartType] = Math.min(existing.chartRanks[chartType] ?? rank, rank);
      }
      return;
    }

    // Extract specific game sub-genre (e.g. ["Games", "Puzzle"] -> "Puzzle")
    const subGenre =
      genres.find((g) => g.toLowerCase() !== 'games' && g.toLowerCase() !== 'entertainment') ||
      primaryGenre;

    const price = typeof item.price === 'number' ? item.price : 0;
    const record: RawGameData = {
      id: key,
      storeId,
      platform: 'ios',
      country,
      title: item.title || storeId,
      developer: item.developer || 'Unknown',
      icon: item.icon || '',
      url: item.url || `https://apps.apple.com/${country}/app/id${storeId}`,
      genre: subGenre,
      genreId: item.primaryGenreId ? String(item.primaryGenreId) : undefined,
      summary: typeof item.description === 'string' ? item.description.slice(0, 220) : '',
      description: typeof item.description === 'string' ? item.description.slice(0, 600) : '',
      score: typeof item.score === 'number' ? Number(item.score.toFixed(2)) : 0,
      ratings: typeof item.reviews === 'number' ? item.reviews : 0,
      reviews: typeof item.reviews === 'number' ? item.reviews : 0,
      price,
      free: item.free !== undefined ? Boolean(item.free) : price === 0,
      offersIAP: price === 0,
      adSupported: price === 0,
      released: toIsoDate(item.released),
      updated: toIsoDate(item.updated),
      screenshots: Array.isArray(item.screenshots) ? item.screenshots.slice(0, 4) : [],
      chartRanks: {},
      matchedNiches: [],
    };

    if (chartType && rank !== undefined) {
      record.chartRanks[chartType] = rank;
    }
    gamesMap.set(key, record);
  };

  // 1. Crawl iOS Top Charts for Games (category 6014)
  const charts: Array<{ collection: any; field: 'topFree' | 'topGrossing' | 'topPaid'; label: string }> = [
    { collection: store.collection.TOP_FREE_IOS, field: 'topFree', label: 'TOP_FREE_IOS' },
    { collection: store.collection.TOP_GROSSING_IOS, field: 'topGrossing', label: 'TOP_GROSSING_IOS' },
    { collection: store.collection.TOP_PAID_IOS, field: 'topPaid', label: 'TOP_PAID_IOS' },
  ];

  for (const chart of charts) {
    try {
      const results = await store.list({
        collection: chart.collection,
        category: store.category.GAMES,
        num: chartLimit,
        country,
        fullDetail: true,
      });
      results.forEach((item: any, idx: number) => upsert(item, chart.field, idx + 1));
      console.log(`  [iOS:${country}] ${chart.label}: ${results.length} games`);
    } catch (err) {
      console.warn(`  [iOS:${country}] Failed ${chart.label}:`, (err as Error).message);
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  // 1b. Crawl core iOS sub-genre charts for deeper discovery
  const iosSubGenres = quick
    ? [7012, 7003, 7015] // Puzzle, Casual, Simulation
    : [7012, 7003, 7015, 7017, 7001, 7014, 7005, 7019]; // Puzzle, Casual, Sim, Strategy, Action, RPG, Card, Word
  const subGenreLimit = quick ? 10 : 30;

  for (const genreId of iosSubGenres) {
    try {
      const results = await store.list({
        collection: store.collection.TOP_FREE_IOS,
        category: genreId,
        num: subGenreLimit,
        country,
        fullDetail: true,
      });
      results.forEach((item: any) => upsert(item, undefined, undefined, false));
    } catch {
      // Optional sub-genre
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  // 2. Discover candidate games for Micro-Niches (matched strictly later via word-boundary)
  const nichesToScan = quick ? config.microNiches.slice(0, 8) : config.microNiches;
  for (const niche of nichesToScan) {
    const query = niche.keywords[0];
    try {
      const results = await store.search({
        term: `${query} game`,
        num: nicheLimit,
        country,
        lang: 'en-us',
      });
      results.forEach((item: any) => upsert(item, undefined, undefined, true));
    } catch (err) {
      console.warn(`  [iOS:${country}] Niche search "${query}" failed:`, (err as Error).message);
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  const allGames = Array.from(gamesMap.values());
  console.log(`  [iOS:${country}] Finished with ${allGames.length} verified games.`);
  return allGames;
}
