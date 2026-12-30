import fs from 'node:fs/promises';
import path from 'node:path';
import { collectInstallReadings, computeInstallVelocity } from './analytics/installs.ts';
import type { GameHistoryMap, LatestDataset } from './types.ts';

/**
 * Copies maxInstalls from the saved snapshots into history.json and recomputes the install rate in
 * latest.json. Unlike recalculateHistory.ts it leaves estimates, niches and AI reports untouched.
 */
const SNAPSHOTS_DIR = path.join(process.cwd(), 'data', 'snapshots');
const PUBLIC_DATA_DIR = path.join(process.cwd(), 'public', 'data');
const HISTORY_PATH = path.join(PUBLIC_DATA_DIR, 'history.json');
const LATEST_PATH = path.join(PUBLIC_DATA_DIR, 'latest.json');

const readJson = async <T>(file: string) => JSON.parse(await fs.readFile(file, 'utf-8')) as T;
const writeJson = (file: string, data: unknown) => fs.writeFile(file, JSON.stringify(data, null, 2), 'utf-8');

const history = await readJson<GameHistoryMap>(HISTORY_PATH);
const files = (await fs.readdir(SNAPSHOTS_DIR)).filter((f) => f.endsWith('.json')).sort();

for (const file of files) {
  const snapshot = await readJson<LatestDataset>(path.join(SNAPSHOTS_DIR, file));
  let filled = 0;
  for (const game of snapshot.games) {
    const point = game.maxInstalls && history[game.id]?.find((p) => p.date === snapshot.date);
    if (!point) continue;
    point.maxInstalls = game.maxInstalls;
    filled++;
  }
  console.log(`${snapshot.date}: ${filled} install readings`);
}

const latest = await readJson<LatestDataset>(LATEST_PATH);
const readings = collectInstallReadings(history);
for (const game of latest.games) {
  Object.assign(game.metrics, computeInstallVelocity(game.maxInstalls, latest.date, readings.get(game.storeId)));
}

await writeJson(HISTORY_PATH, history);
await writeJson(LATEST_PATH, latest);
console.log(`Install rate available for ${latest.games.filter((g) => g.metrics.installsDaily != null).length} records.`);
