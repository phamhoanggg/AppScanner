import type { EnrichedGame, GameHistoryMap, GameHistoryPoint, RawGameData } from '../types.ts';

/** Google refreshes its counter irregularly, so the daily rate is averaged over up to this many days. */
export const INSTALL_WINDOW_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface InstallReading {
  date: string;
  installs: number;
}

export interface InstallVelocity {
  installsDaily: number | null;
  installsWindowDays: number | null;
}

/**
 * Google Play install counts are worldwide, so readings from every crawled country belong to the
 * same app. Groups them by storeId, keeping the highest reading of each day, oldest first.
 */
export function collectInstallReadings(historyMap: GameHistoryMap): Map<string, InstallReading[]> {
  const byApp = new Map<string, Map<string, number>>();
  for (const [gameId, points] of Object.entries(historyMap)) {
    const [platform, , ...rest] = gameId.split(':');
    if (platform !== 'android') continue;
    const storeId = rest.join(':');
    for (const point of points) {
      if (!point.maxInstalls) continue;
      const days = byApp.get(storeId) ?? new Map<string, number>();
      days.set(point.date, Math.max(days.get(point.date) ?? 0, point.maxInstalls));
      byApp.set(storeId, days);
    }
  }

  const result = new Map<string, InstallReading[]>();
  for (const [storeId, days] of byApp) {
    result.set(
      storeId,
      Array.from(days, ([date, installs]) => ({ date, installs })).sort((a, b) => a.date.localeCompare(b.date))
    );
  }
  return result;
}

/** Average worldwide installs per day since the oldest reading inside the window. */
export function computeInstallVelocity(
  currentInstalls: number | undefined,
  today: string,
  readings: InstallReading[] = []
): InstallVelocity {
  const none = { installsDaily: null, installsWindowDays: null };
  if (!currentInstalls) return none;

  const todayMs = Date.parse(today);
  for (const reading of readings) {
    const days = Math.round((todayMs - Date.parse(reading.date)) / DAY_MS);
    if (days < 1 || days > INSTALL_WINDOW_DAYS) continue;
    return {
      installsDaily: Math.round((currentInstalls - reading.installs) / days),
      installsWindowDays: days,
    };
  }
  return none;
}

export function toHistoryPoint(game: EnrichedGame, date: string): GameHistoryPoint {
  return {
    date,
    rankFree: game.chartRanks.topFree ?? null,
    rankGrossing: game.chartRanks.topGrossing ?? null,
    ratings: game.ratings,
    score: game.score,
    ...installField(game),
    estDailyDownloads: game.metrics.estDailyDownloads,
    estDailyRevenue: game.metrics.estDailyRevenue,
  };
}

function installField(game: RawGameData): Pick<GameHistoryPoint, 'maxInstalls'> {
  return game.maxInstalls ? { maxInstalls: game.maxInstalls } : {};
}
