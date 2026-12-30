import type { CountryCode, EnrichedGame, Platform, ReportSegment } from './types.ts';

/** Key of a platform/country filter combination, e.g. "ios:vn" or "all:all". */
export function segmentKey(platform: 'all' | Platform, country: 'all' | CountryCode): string {
  return `${platform}:${country}`;
}

/** The same app is listed once per country; this identifies the app itself. */
export function appKey(game: Pick<EnrichedGame, 'platform' | 'storeId'>): string {
  return `${game.platform}:${game.storeId}`;
}

export function countUniqueApps(games: Pick<EnrichedGame, 'platform' | 'storeId'>[]): number {
  return new Set(games.map(appKey)).size;
}

/** Keeps the first row of each app, so one hit does not fill a top list with its country variants. */
export function uniqueByApp(games: EnrichedGame[]): EnrichedGame[] {
  const seen = new Set<string>();
  return games.filter((g) => {
    const key = appKey(g);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function rankNewReleases(games: EnrichedGame[]): EnrichedGame[] {
  const recent = games.filter(
    (g) => g.metrics.daysSinceRelease !== null && g.metrics.daysSinceRelease <= 45
  );
  // Android velocity is worldwide and so equal in every country: show the app's biggest market.
  const biggestMarket = uniqueByApp(
    recent.sort((a, b) => b.metrics.estDailyDownloads - a.metrics.estDailyDownloads)
  );
  return biggestMarket.sort((a, b) => b.metrics.ratingVelocity - a.metrics.ratingVelocity);
}

export function rankMovers(games: EnrichedGame[]): EnrichedGame[] {
  return uniqueByApp(
    [...games].sort(
      (a, b) =>
        b.metrics.momentumScore - a.metrics.momentumScore ||
        b.metrics.estDailyDownloads - a.metrics.estDailyDownloads
    )
  );
}

export function buildSegment(games: EnrichedGame[]): ReportSegment {
  return {
    kpis: {
      totalGamesTracked: countUniqueApps(games),
      marketRecords: games.length,
      newReleases30d: countUniqueApps(
        games.filter((g) => g.metrics.daysSinceRelease !== null && g.metrics.daysSinceRelease <= 30)
      ),
      androidGames: countUniqueApps(games.filter((g) => g.platform === 'android')),
      iosGames: countUniqueApps(games.filter((g) => g.platform === 'ios')),
      totalEstDailyDownloads: games.reduce((s, g) => s + g.metrics.estDailyDownloads, 0),
      totalEstDailyRevenue: games.reduce((s, g) => s + g.metrics.estDailyRevenue, 0),
    },
    topNewBreakouts: rankNewReleases(games).slice(0, 5).map((g) => g.id),
    topMomentumMovers: rankMovers(games).slice(0, 5).map((g) => g.id),
  };
}

export function buildSegments(
  games: EnrichedGame[],
  countries: CountryCode[]
): Record<string, ReportSegment> {
  const segments: Record<string, ReportSegment> = {};
  for (const platform of ['all', 'android', 'ios'] as const) {
    for (const country of ['all', ...countries]) {
      segments[segmentKey(platform, country)] = buildSegment(
        games.filter(
          (g) =>
            (platform === 'all' || g.platform === platform) &&
            (country === 'all' || g.country === country)
        )
      );
    }
  }
  return segments;
}
