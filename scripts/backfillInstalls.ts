import fs from 'node:fs/promises';
import path from 'node:path';
import { collectInstallReadings, computeInstallVelocity } from './analytics/installs.ts';
import { readHistory, writeHistory, writeJson } from './output.ts';
import type { LatestDataset } from './types.ts';

/**
 * Copies maxInstalls from the saved snapshots into history/*.json and recomputes the install rate in
 * latest.json. Unlike recalculateHistory.ts it leaves estimates, niches and AI reports untouched.
 */
const SNAPSHOTS_DIR = path.join(process.cwd(), 'data', 'snapshots');
const LATEST_PATH = path.join(process.cwd(), 'public', 'data', 'latest.json');

const readDataset = async (file: string) => JSON.parse(await fs.readFile(file, 'utf-8')) as LatestDataset;

const latest = await readDataset(LATEST_PATH);
const latestById = new Map(latest.games.map((g) => [g.id, g]));
const history = await readHistory();
const files = (await fs.readdir(SNAPSHOTS_DIR)).filter((f) => f.endsWith('.json')).sort();

for (const file of files) {
  const snapshot = await readDataset(path.join(SNAPSHOTS_DIR, file));
  let filled = 0;
  for (const { id, maxInstalls } of snapshot.games) {
    if (!maxInstalls) continue;
    const point = history[id]?.find((p) => p.date === snapshot.date);
    if (point) {
      point.maxInstalls = maxInstalls;
      filled++;
    }
    const current = snapshot.date === latest.date && latestById.get(id);
    if (current) current.maxInstalls = maxInstalls;
  }
  console.log(`${snapshot.date}: ${filled} install readings`);
}

const readings = collectInstallReadings(history);
for (const game of latest.games) {
  Object.assign(game.metrics, computeInstallVelocity(game.maxInstalls, latest.date, readings.get(game.storeId)));
}

await writeHistory(history);
await writeJson(LATEST_PATH, latest, false);
console.log(`Install rate available for ${latest.games.filter((g) => g.metrics.installsDaily != null).length} records.`);
