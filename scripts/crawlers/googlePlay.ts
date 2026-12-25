import gplayRaw from 'google-play-scraper';
import type { CountryCode, CrawlerConfig, RawGameData } from '../types.ts';

const gplay: any = gplayRaw;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
  }
  return undefined;
}

function makeGameKey(country: CountryCode, appId: string): string {
  return `android:${country}:${appId}`;
}

export async function crawlGooglePlay(
  country: CountryCode,
  config: CrawlerConfig,
  quick: boolean
): Promise<RawGameData[]> {
  const chartLimit = quick ? config.quickChartLimit : config.chartLimit;
  const nicheLimit = quick ? config.quickNicheSearchLimit : config.nicheSearchLimit;
  const gamesMap = new Map<string, RawGameData>();

  const upsertBase = (
    item: any,
    chartType?: 'topFree' | 'topGrossing' | 'topPaid',
    rank?: number
  ) => {
    const appId = item?.appId;
    if (!appId) return;
    const key = makeGameKey(country, appId);
    const existing = gamesMap.get(key);

    if (existing) {
      if (chartType && rank !== undefined) {
        existing.chartRanks[chartType] = Math.min(existing.chartRanks[chartType] ?? rank, rank);
      }
      return;
    }

    const record: RawGameData = {
      id: key,
      storeId: appId,
      platform: 'android',
      country,
      title: item.title || appId,
      developer: item.developer || 'Unknown',
      icon: item.icon || '',
      url: item.url || `https://play.google.com/store/apps/details?id=${appId}`,
      genre: item.genre || 'Games',
      genreId: item.genreId,
      summary: item.summary || '',
      score: typeof item.score === 'number' ? Number(item.score.toFixed(2)) : 0,
      ratings: typeof item.ratings === 'number' ? item.ratings : 0,
      reviews: typeof item.reviews === 'number' ? item.reviews : 0,
      price: typeof item.price === 'number' ? item.price : 0,
      free: item.free !== undefined ? Boolean(item.free) : (item.price ?? 0) === 0,
      offersIAP: Boolean(item.offersIAP),
      iapRange: item.inAppProductPrice || undefined,
      adSupported: Boolean(item.adSupported),
      minInstalls: typeof item.minInstalls === 'number' ? item.minInstalls : undefined,
      maxInstalls: typeof item.maxInstalls === 'number' ? item.maxInstalls : undefined,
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

  // 1. Crawl Top Charts for GAME category
  const charts: Array<{ collection: any; field: 'topFree' | 'topGrossing' | 'topPaid'; label: string }> = [
    { collection: gplay.collection.TOP_FREE, field: 'topFree', label: 'TOP_FREE' },
    { collection: gplay.collection.GROSSING, field: 'topGrossing', label: 'GROSSING' },
    { collection: gplay.collection.TOP_PAID, field: 'topPaid', label: 'TOP_PAID' },
  ];

  for (const chart of charts) {
    try {
      const results = await gplay.list({
        category: gplay.category.GAME,
        collection: chart.collection,
        num: chartLimit,
        country,
        lang: country === 'vn' ? 'vi' : 'en',
        fullDetail: false,
      });
      results.forEach((item: any, idx: number) => upsertBase(item, chart.field, idx + 1));
      console.log(`  [GP:${country}] ${chart.label}: ${results.length} games`);
    } catch (err) {
      console.warn(`  [GP:${country}] Failed ${chart.label}:`, (err as Error).message);
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  // 1b. Crawl Sub-Genre Top Free charts for deeper coverage (100-200+ games across genres)
  const subGenres = quick
    ? [gplay.category.GAME_PUZZLE, gplay.category.GAME_CASUAL, gplay.category.GAME_SIMULATION]
    : [
        gplay.category.GAME_PUZZLE,
        gplay.category.GAME_CASUAL,
        gplay.category.GAME_SIMULATION,
        gplay.category.GAME_STRATEGY,
        gplay.category.GAME_ACTION,
        gplay.category.GAME_ROLE_PLAYING,
        gplay.category.GAME_ARCADE,
        gplay.category.GAME_CARD,
        gplay.category.GAME_ADVENTURE,
        gplay.category.GAME_WORD,
      ];
  const subGenreLimit = quick ? 10 : 30;

  for (const cat of subGenres) {
    if (!cat) continue;
    try {
      const results = await gplay.list({
        category: cat,
        collection: gplay.collection.TOP_FREE,
        num: subGenreLimit,
        country,
        lang: 'en',
        fullDetail: false,
      });
      // Do not overwrite main GAME topFree rank; just discover games into the pool
      results.forEach((item: any) => upsertBase(item));
    } catch {
      // Sub-genre optional
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  // 2. Discover candidate games for Micro-Niches (DO NOT blindly assign nicheId here — matchMicroNiches verifies via word-boundary)
  const nichesToScan = quick ? config.microNiches.slice(0, 8) : config.microNiches;
  for (const niche of nichesToScan) {
    const query = niche.keywords[0];
    try {
      const results = await gplay.search({
        term: `${query} game`,
        num: nicheLimit,
        country,
        lang: 'en',
        fullDetail: false,
      });
      results.forEach((item: any) => upsertBase(item));
    } catch (err) {
      console.warn(`  [GP:${country}] Niche search "${query}" failed:`, (err as Error).message);
    }
    await sleep(config.delayBetweenRequestsMs);
  }

  // 3. Enrich ALL discovered games (released date, installs, IAP, ratings, genre) with bounded concurrency
  const allGames = Array.from(gamesMap.values());
  const maxDetailFetch = quick ? Math.min(allGames.length, 120) : Math.min(allGames.length, 650);
  const toEnrich = allGames
    .sort((a, b) => {
      const aChart = (a.chartRanks.topFree ?? 999) + (a.chartRanks.topGrossing ?? 999);
      const bChart = (b.chartRanks.topFree ?? 999) + (b.chartRanks.topGrossing ?? 999);
      return aChart - bChart;
    })
    .slice(0, maxDetailFetch);

  console.log(`  [GP:${country}] Enriching ${toEnrich.length}/${allGames.length} games...`);

  const concurrency = Math.max(1, config.detailFetchConcurrency);
  let cursor = 0;

  async function worker() {
    while (cursor < toEnrich.length) {
      const idx = cursor++;
      const game = toEnrich[idx];
      try {
        let detail: any = await gplay.app({
          appId: game.storeId,
          country,
          lang: 'en',
        });
        // Fallback to US/en if localized Play page omitted release date or ratings
        if ((!detail?.released || !detail?.ratings) && country.toLowerCase() !== 'us') {
          try {
            const usDetail: any = await gplay.app({
              appId: game.storeId,
              country: 'us',
              lang: 'en',
            });
            detail = {
              ...usDetail,
              ...detail,
              released: detail.released || usDetail.released,
              ratings: detail.ratings || usDetail.ratings,
              reviews: detail.reviews || usDetail.reviews,
              minInstalls: detail.minInstalls || usDetail.minInstalls,
            };
          } catch {
            // Keep original detail
          }
        }
        game.genre = detail.genre || game.genre;
        game.genreId = detail.genreId || game.genreId;
        game.summary = detail.summary || game.summary;
        game.description = typeof detail.description === 'string' ? detail.description.slice(0, 600) : game.description;
        game.score = typeof detail.score === 'number' ? Number(detail.score.toFixed(2)) : game.score;
        game.ratings = typeof detail.ratings === 'number' ? detail.ratings : game.ratings;
        game.reviews = typeof detail.reviews === 'number' ? detail.reviews : game.reviews;
        game.price = typeof detail.price === 'number' ? detail.price : game.price;
        game.free = detail.free !== undefined ? Boolean(detail.free) : game.free;
        game.offersIAP = Boolean(detail.offersIAP);
        game.iapRange = detail.inAppProductPrice || game.iapRange;
        game.adSupported = Boolean(detail.adSupported);
        game.minInstalls = typeof detail.minInstalls === 'number' ? detail.minInstalls : game.minInstalls;
        game.maxInstalls = typeof detail.maxInstalls === 'number' ? detail.maxInstalls : game.maxInstalls;
        game.released = toIsoDate(detail.released) || game.released;
        game.updated = toIsoDate(detail.updated) || game.updated;
        if (Array.isArray(detail.screenshots) && detail.screenshots.length > 0) {
          game.screenshots = detail.screenshots.slice(0, 4);
        }
      } catch {
        // Keep base listing fields if detail call fails
      }
      await sleep(Math.max(80, config.delayBetweenRequestsMs / 2));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  // 4. Filter out non-games that slipped through keyword searches
  const gameRecords = allGames.filter((g) => {
    if (!g.genreId) return true;
    return g.genreId.startsWith('GAME');
  });

  // 5. Fetch a few low-star review snippets for top niche games (for pain-point analysis)
  const painPointTargets = gameRecords
    .filter((g) => g.matchedNiches.length > 0 && g.ratings > 500)
    .slice(0, quick ? 6 : 18);

  for (const game of painPointTargets) {
    try {
      const rev: any = await gplay.reviews({
        appId: game.storeId,
        sort: gplay.sort.HELPFULNESS,
        num: 15,
        country,
        lang: 'en',
      });
      const list = Array.isArray(rev?.data) ? rev.data : Array.isArray(rev) ? rev : [];
      const complaints = list
        .filter((r: any) => typeof r.score === 'number' && r.score <= 3 && typeof r.text === 'string' && r.text.length > 25)
        .slice(0, 3)
        .map((r: any) => r.text.replace(/\s+/g, ' ').trim().slice(0, 180));
      if (complaints.length > 0) {
        game.sampleComplaints = complaints;
      }
    } catch {
      // Optional enrichment
    }
    await sleep(150);
  }

  console.log(`  [GP:${country}] Finished with ${gameRecords.length} verified games.`);
  return gameRecords;
}
