import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Load local .env file if present (without overriding existing process.env / GitHub Secrets)
function loadLocalEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  try {
    const content = readFileSync(envPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && !process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}
loadLocalEnv();
import { crawlGooglePlay } from './crawlers/googlePlay.ts';
import { crawlAppStore } from './crawlers/appStore.ts';
import { crawlAppBrain } from './crawlers/appBrain.ts';
import { crawlSocialTrends } from './crawlers/socialTrends.ts';
import { crawlAppleRss } from './providers/appleRss.ts';
import { crawlYouTubeApi } from './providers/youtubeApi.ts';
import { crawlRedditApi } from './providers/redditApi.ts';
import { crawlSteamApi } from './providers/steamApi.ts';
import { crawlTwitchApi } from './providers/twitchApi.ts';
import { ProviderRunTracker } from './providers/base.ts';
import { enrichGames } from './analytics/estimator.ts';
import { analyzeNiches } from './analytics/nicheAnalyzer.ts';
import { generateDailyReport } from './analytics/reportGenerator.ts';
import type {
  CrawlerConfig,
  GameHistoryMap,
  LatestDataset,
  ProviderHealthRecord,
  ProvidersHealthDataset,
  RawGameData,
  ReportIndexItem,
  TrendRadarDataset,
} from './types.ts';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'config', 'crawler.config.json');
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
const PUBLIC_DATA_DIR = path.join(ROOT, 'public', 'data');
const PUBLIC_REPORTS_DIR = path.join(PUBLIC_DATA_DIR, 'reports');

async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(filePath: string, data: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function mergeRawGames(lists: RawGameData[][]): RawGameData[] {
  const map = new Map<string, RawGameData>();

  for (const list of lists) {
    for (const item of list) {
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, {
          ...item,
          sources: item.sources ?? [item.platform === 'ios' ? 'app-store' : 'google-play'],
        });
        continue;
      }

      // Merge sources
      const srcSet = new Set([
        ...(existing.sources ?? [existing.platform === 'ios' ? 'app-store' : 'google-play']),
        ...(item.sources ?? [item.platform === 'ios' ? 'app-store' : 'google-play']),
      ]);
      existing.sources = Array.from(srcSet);

      // Merge chart ranks (prefer better/non-undefined rank)
      if (item.chartRanks.topFree !== undefined) {
        existing.chartRanks.topFree = Math.min(
          existing.chartRanks.topFree ?? item.chartRanks.topFree,
          item.chartRanks.topFree
        );
      }
      if (item.chartRanks.topGrossing !== undefined) {
        existing.chartRanks.topGrossing = Math.min(
          existing.chartRanks.topGrossing ?? item.chartRanks.topGrossing,
          item.chartRanks.topGrossing
        );
      }
      if (item.chartRanks.topPaid !== undefined) {
        existing.chartRanks.topPaid = Math.min(
          existing.chartRanks.topPaid ?? item.chartRanks.topPaid,
          item.chartRanks.topPaid
        );
      }
      if (item.chartRanks.topNewFree !== undefined) {
        existing.chartRanks.topNewFree = Math.min(
          existing.chartRanks.topNewFree ?? item.chartRanks.topNewFree,
          item.chartRanks.topNewFree
        );
      }
      if (item.appBrainDeltaFree !== undefined && existing.appBrainDeltaFree === undefined) {
        existing.appBrainDeltaFree = item.appBrainDeltaFree;
      }

      // Fill missing metadata if the second source had richer details
      if (!existing.released && item.released) existing.released = item.released;
      if (!existing.minInstalls && item.minInstalls) existing.minInstalls = item.minInstalls;
      if (existing.ratings === 0 && item.ratings > 0) existing.ratings = item.ratings;
      if (existing.score === 0 && item.score > 0) existing.score = item.score;
      if (existing.genre === 'Games' && item.genre && item.genre !== 'Games') existing.genre = item.genre;
      if (!existing.icon && item.icon) existing.icon = item.icon;
      for (const n of item.matchedNiches) {
        if (!existing.matchedNiches.includes(n)) existing.matchedNiches.push(n);
      }
    }
  }

  return Array.from(map.values());
}

async function main() {
  const quick = process.argv.includes('--quick');
  const today = new Date().toISOString().slice(0, 10);
  const config = await readJsonSafe<CrawlerConfig>(CONFIG_PATH, null as any);
  if (!config) {
    throw new Error(`Missing crawler config at ${CONFIG_PATH}`);
  }

  console.log(`\n=== AppScanner Mobile Game Crawler (${today}) [${quick ? 'QUICK' : 'FULL'}] ===`);
  const countries = quick ? [config.countries[0] || 'us'] : config.countries;

  // 1. Crawl Store & Chart Providers (with Provider Health tracking)
  const providerHealthList: ProviderHealthRecord[] = [];
  const collectedLists: RawGameData[][] = [];

  const gpTracker = new ProviderRunTracker('google-play', 'Google Play Scraper', 'store_chart', true);
  const iosTracker = new ProviderRunTracker('app-store', 'App Store Scraper', 'store_chart', true);
  const abTracker = new ProviderRunTracker('appbrain', 'AppBrain Rankings', 'store_chart', true);

  const [appleRssResult] = await Promise.all([
    crawlAppleRss(countries, config, quick),
    (async () => {
      for (const country of countries) {
        console.log(`\n-> Crawling market: ${country.toUpperCase()}`);
        const [gpGames, appBrainGames, iosGames] = await Promise.all([
          crawlGooglePlay(country, config, quick).catch((e) => {
            gpTracker.addError(e);
            return [] as RawGameData[];
          }),
          crawlAppBrain(country, config, quick).catch((e) => {
            abTracker.addError(e);
            return [] as RawGameData[];
          }),
          crawlAppStore(country, config, quick).catch((e) => {
            iosTracker.addError(e);
            return [] as RawGameData[];
          }),
        ]);
        gpTracker.recordsCollected += gpGames.length;
        abTracker.recordsCollected += appBrainGames.length;
        iosTracker.recordsCollected += iosGames.length;
        collectedLists.push(gpGames, appBrainGames, iosGames);
      }
    })(),
  ]);

  if (abTracker.recordsCollected === 0) {
    abTracker.addError('Không lấy được dữ liệu (HTTP 429 rate-limit)');
  }

  collectedLists.push(appleRssResult.games);
  providerHealthList.push(
    appleRssResult.health,
    gpTracker.finish('Top 100 + Sub-genres + Full Enrichment'),
    iosTracker.finish('Top 100 + Sub-genres + iTunes Search'),
    abTracker.finish('Top New Free + Charts')
  );

  const rawGames = mergeRawGames(collectedLists);

  console.log(`\nTotal raw mobile games collected: ${rawGames.length}`);
  if (rawGames.length === 0) {
    throw new Error('No games were crawled. Aborting to prevent overwriting existing data.');
  }

  // 2. Load existing history & enrich games
  const historyPath = path.join(PUBLIC_DATA_DIR, 'history.json');
  const historyMap = await readJsonSafe<GameHistoryMap>(historyPath, {});

  const enrichedGames = enrichGames(rawGames, today, historyMap, config);

  // 3. Update rolling history (keep up to historyRetentionDays points per game)
  const retention = config.historyRetentionDays || 90;
  for (const game of enrichedGames) {
    const list = historyMap[game.id] ?? [];
    const point = {
      date: today,
      rankFree: game.chartRanks.topFree ?? null,
      rankGrossing: game.chartRanks.topGrossing ?? null,
      ratings: game.ratings,
      score: game.score,
      estDailyDownloads: game.metrics.estDailyDownloads,
      estDailyRevenue: game.metrics.estDailyRevenue,
    };
    const existingIdx = list.findIndex((p) => p.date === today);
    if (existingIdx >= 0) {
      list[existingIdx] = point;
    } else {
      list.push(point);
    }
    historyMap[game.id] = list.slice(-retention);
  }

  // 4. Analyze Niches (Blue Ocean / Opportunity Matrix)
  const niches = analyzeNiches(enrichedGames, config);
  console.log(
    `Analyzed ${niches.length} niches (${niches.filter((n) => n.quadrant === 'blue_ocean').length} Blue Ocean).`
  );

  // 5. Crawl Social, Search, WeChat/China + Steam, YouTube, Reddit & Twitch APIs
  const trendsPath = path.join(PUBLIC_DATA_DIR, 'trends.json');
  const prevTrends = await readJsonSafe<TrendRadarDataset | null>(trendsPath, null);
  const socialTracker = new ProviderRunTracker('social-rss-search', 'WeChat / Industry RSS & Search Suggest', 'social_search', true);

  const [trendsDataset, steamResult, ytResult, redditResult, twitchResult] = await Promise.all([
    crawlSocialTrends(today, config, prevTrends, quick),
    crawlSteamApi(config, quick),
    crawlYouTubeApi(config, quick),
    crawlRedditApi(config, quick),
    crawlTwitchApi(config, quick),
  ]);

  socialTracker.recordsCollected =
    trendsDataset.summary.totalSignals + trendsDataset.summary.searchSuggestionsCount;
  providerHealthList.push(
    socialTracker.finish('WeChat/News, DoF, Naavik, GameRefinery, itch.io, Search Suggest'),
    steamResult.health,
    ytResult.health,
    redditResult.health,
    twitchResult.health
  );

  // Merge official API signals (Steam, YouTube, Reddit, Twitch) into Trend Radar dataset
  const extraSignals = [
    ...ytResult.signals,
    ...redditResult.signals,
    ...twitchResult.signals,
    ...steamResult.signals,
  ];
  if (extraSignals.length > 0) {
    trendsDataset.socialViralSignals = [...extraSignals, ...trendsDataset.socialViralSignals];
    trendsDataset.summary.socialViralCount = trendsDataset.socialViralSignals.length;
    trendsDataset.summary.totalSignals =
      trendsDataset.wechatChinaSignals.length + trendsDataset.socialViralSignals.length;
  }

  const providersHealth: ProvidersHealthDataset = {
    date: today,
    generatedAt: new Date().toISOString(),
    providers: providerHealthList,
  };

  // 6. Generate Daily Report
  const report = await generateDailyReport(today, countries, enrichedGames, niches);

  // 7. Write outputs
  const latestDataset: LatestDataset = {
    date: today,
    generatedAt: new Date().toISOString(),
    countries,
    totalGames: enrichedGames.length,
    games: enrichedGames,
  };

  await writeJson(path.join(SNAPSHOTS_DIR, `${today}.json`), latestDataset);
  await writeJson(path.join(PUBLIC_DATA_DIR, 'latest.json'), latestDataset);
  await writeJson(path.join(PUBLIC_DATA_DIR, 'niches.json'), {
    date: today,
    generatedAt: new Date().toISOString(),
    niches,
  });
  await writeJson(trendsPath, trendsDataset);
  await writeJson(path.join(PUBLIC_DATA_DIR, 'providers.json'), providersHealth);
  await writeJson(historyPath, historyMap);
  await writeJson(path.join(PUBLIC_REPORTS_DIR, `${today}.json`), report);

  // Update reports index
  const reportIndexPath = path.join(PUBLIC_REPORTS_DIR, 'index.json');
  const reportIndex = await readJsonSafe<ReportIndexItem[]>(reportIndexPath, []);
  const newItem: ReportIndexItem = {
    date: today,
    totalGamesTracked: report.kpis.totalGamesTracked,
    newReleases30d: report.kpis.newReleases30d,
    blueOceanNicheCount: report.kpis.blueOceanNicheCount,
    provider: report.aiInsight.provider,
  };
  const updatedIndex = [newItem, ...reportIndex.filter((r) => r.date !== today)]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, retention);
  await writeJson(reportIndexPath, updatedIndex);

  // Prune old snapshots beyond retention window
  try {
    const files = (await fs.readdir(SNAPSHOTS_DIR)).filter((f) => f.endsWith('.json')).sort();
    if (files.length > retention) {
      for (const oldFile of files.slice(0, files.length - retention)) {
        await fs.unlink(path.join(SNAPSHOTS_DIR, oldFile));
      }
    }
  } catch {
    // Ignore cleanup errors
  }

  console.log(`\nDone! Output written to public/data/ (AI provider: ${report.aiInsight.provider}).\n`);
}

main().catch((err) => {
  console.error('Crawl pipeline failed:', err);
  process.exit(1);
});
