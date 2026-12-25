import fs from 'node:fs/promises';
import path from 'node:path';
import { enrichGames } from './analytics/estimator.ts';
import { analyzeNiches } from './analytics/nicheAnalyzer.ts';
import { generateDailyReport } from './analytics/reportGenerator.ts';
import type {
  CrawlerConfig,
  GameHistoryMap,
  LatestDataset,
  ReportIndexItem,
} from './types.ts';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'config', 'crawler.config.json');
const SNAPSHOTS_DIR = path.join(ROOT, 'data', 'snapshots');
const PUBLIC_DATA_DIR = path.join(ROOT, 'public', 'data');
const PUBLIC_REPORTS_DIR = path.join(PUBLIC_DATA_DIR, 'reports');

async function writeJson(filePath: string, data: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Replays all saved snapshots in chronological order through the updated FX estimator,
 * strict word-boundary niche matcher, and recalibrated niche scorer to rebuild a clean
 * history.json, latest.json, niches.json, and daily reports.
 */
async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf-8')) as CrawlerConfig;
  const files = (await fs.readdir(SNAPSHOTS_DIR))
    .filter((f) => f.endsWith('.json'))
    .sort();

  if (files.length === 0) {
    console.log('No snapshots found to recalculate.');
    return;
  }

  const historyMap: GameHistoryMap = {};
  const reportIndex: ReportIndexItem[] = [];
  let lastDataset: LatestDataset | null = null;
  let lastNiches: ReturnType<typeof analyzeNiches> = [];

  for (const file of files) {
    const snapPath = path.join(SNAPSHOTS_DIR, file);
    const snap = JSON.parse(await fs.readFile(snapPath, 'utf-8')) as LatestDataset;
    const date = snap.date;

    // Strip previous metrics & matchedNiches so everything is recomputed cleanly
    const rawGames = snap.games.map(({ metrics: _m, firstSeenDate: _f, lastSeenDate: _l, ...raw }) => ({
      ...raw,
      matchedNiches: [],
    }));

    const enriched = enrichGames(rawGames, date, historyMap, config);

    for (const game of enriched) {
      const list = historyMap[game.id] ?? [];
      const point = {
        date,
        rankFree: game.chartRanks.topFree ?? null,
        rankGrossing: game.chartRanks.topGrossing ?? null,
        ratings: game.ratings,
        score: game.score,
        estDailyDownloads: game.metrics.estDailyDownloads,
        estDailyRevenue: game.metrics.estDailyRevenue,
      };
      const existingIdx = list.findIndex((p) => p.date === date);
      if (existingIdx >= 0) list[existingIdx] = point;
      else list.push(point);
      historyMap[game.id] = list.slice(-(config.historyRetentionDays || 90));
    }

    const niches = analyzeNiches(enriched, config);
    const report = await generateDailyReport(date, snap.countries, enriched, niches);

    const updatedSnap: LatestDataset = {
      ...snap,
      totalGames: enriched.length,
      games: enriched,
    };

    await writeJson(snapPath, updatedSnap);
    await writeJson(path.join(PUBLIC_REPORTS_DIR, `${date}.json`), report);

    reportIndex.push({
      date,
      totalGamesTracked: report.kpis.totalGamesTracked,
      newReleases30d: report.kpis.newReleases30d,
      blueOceanNicheCount: report.kpis.blueOceanNicheCount,
      provider: report.aiInsight.provider,
    });

    lastDataset = updatedSnap;
    lastNiches = niches;
    console.log(
      `Recalculated ${date}: ${enriched.length} games, estDailyRev=$${report.kpis.totalEstDailyRevenue.toLocaleString()}, BlueOcean=${report.kpis.blueOceanNicheCount}`
    );
  }

  if (lastDataset) {
    await writeJson(path.join(PUBLIC_DATA_DIR, 'latest.json'), lastDataset);
    await writeJson(path.join(PUBLIC_DATA_DIR, 'niches.json'), {
      date: lastDataset.date,
      generatedAt: new Date().toISOString(),
      niches: lastNiches,
    });
    await writeJson(path.join(PUBLIC_DATA_DIR, 'history.json'), historyMap);
    await writeJson(
      path.join(PUBLIC_REPORTS_DIR, 'index.json'),
      reportIndex.sort((a, b) => b.date.localeCompare(a.date))
    );
  }

  console.log('Done recalculating all historical data!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
