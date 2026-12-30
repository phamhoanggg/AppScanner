import fs from 'node:fs/promises';
import path from 'node:path';
import { appKey, countUniqueApps } from './segments.ts';
import type { EnrichedGame, GameHistoryMap, LatestDataset } from './types.ts';

const PUBLIC_DATA_DIR = path.join(process.cwd(), 'public', 'data');
const HISTORY_DIR = path.join(PUBLIC_DATA_DIR, 'history');

export async function writeJson(filePath: string, data: unknown, pretty = true) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, pretty ? 2 : undefined), 'utf-8');
}

/** Drops the long text and media fields that no list, table or drawer on the site displays. */
export function toClientGame(game: EnrichedGame): EnrichedGame {
  const { description: _d, summary: _s, updated: _u, sources: _src, ...rest } = game;
  return { ...rest, screenshots: [] };
}

/** latest.json is what every page loads; summaries.json is only fetched by the visual search page. */
export async function writeLatest(dataset: LatestDataset) {
  const summaries: Record<string, string> = {};
  for (const g of dataset.games) {
    if (g.summary) summaries[appKey(g)] ??= g.summary;
  }
  await writeJson(
    path.join(PUBLIC_DATA_DIR, 'latest.json'),
    {
      ...dataset,
      uniqueGames: countUniqueApps(dataset.games),
      games: dataset.games.map(toClientGame),
    },
    false
  );
  await writeJson(path.join(PUBLIC_DATA_DIR, 'summaries.json'), summaries, false);
}

/** "android:us:com.foo" -> "android-us" */
export function historyShard(gameId: string): string {
  return gameId.split(':').slice(0, 2).join('-');
}

/**
 * History is split per store and country: the site loads one small file when a game is opened, and no
 * single file grows towards GitHub's 100 MB limit as the retention window fills up.
 */
export async function writeHistory(history: GameHistoryMap) {
  const shards: Record<string, GameHistoryMap> = {};
  for (const [id, points] of Object.entries(history)) {
    (shards[historyShard(id)] ??= {})[id] = points;
  }
  for (const [name, shard] of Object.entries(shards)) {
    await writeJson(path.join(HISTORY_DIR, `${name}.json`), shard, false);
  }
}

export async function readHistory(): Promise<GameHistoryMap> {
  let files: string[];
  try {
    files = (await fs.readdir(HISTORY_DIR)).filter((f) => f.endsWith('.json'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw err;
  }
  // A corrupt shard must stop the crawl: silently starting from empty history would overwrite it.
  const shards = await Promise.all(
    files.map(
      async (f) => JSON.parse(await fs.readFile(path.join(HISTORY_DIR, f), 'utf-8')) as GameHistoryMap
    )
  );
  return Object.assign({}, ...shards);
}

export function appendHistory(
  history: GameHistoryMap,
  games: EnrichedGame[],
  date: string,
  retention: number
) {
  for (const game of games) {
    const point = {
      date,
      rankFree: game.chartRanks.topFree ?? null,
      rankGrossing: game.chartRanks.topGrossing ?? null,
      // Store the gap as 0, not the carried value, so the next delta spans the right number of days.
      ratings: game.ratingsCarried ? 0 : game.ratings,
      score: game.score,
      maxInstalls: game.maxInstalls,
      estDailyDownloads: game.metrics.estDailyDownloads,
      estDailyRevenue: game.metrics.estDailyRevenue,
    };
    const list = (history[game.id] ?? []).filter((p) => p.date !== date);
    history[game.id] = [...list, point].slice(-retention);
  }
}
