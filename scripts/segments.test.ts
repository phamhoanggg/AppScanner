import { describe, expect, it } from 'vitest';
import { buildSegments, segmentKey } from './segments.ts';
import { appendHistory, historyShard } from './output.ts';
import type { EnrichedGame, GameHistoryMap } from './types.ts';

function game(platform: 'android' | 'ios', country: string, storeId: string, momentumScore: number): EnrichedGame {
  return {
    id: `${platform}:${country}:${storeId}`,
    platform,
    country,
    storeId,
    ratings: 100,
    score: 4,
    chartRanks: {},
    metrics: { daysSinceRelease: 10, momentumScore, ratingVelocity: 1, estDailyDownloads: 10, estDailyRevenue: 5 },
  } as unknown as EnrichedGame;
}

const games = [game('android', 'us', 'a', 90), game('android', 'vn', 'a', 95), game('ios', 'vn', 'b', 50)];

describe('buildSegments', () => {
  const segments = buildSegments(games, ['us', 'vn']);

  it('counts an app once however many countries list it', () => {
    const { kpis } = segments[segmentKey('all', 'all')];
    expect(kpis.totalGamesTracked).toBe(2);
    expect(kpis.marketRecords).toBe(3);
    expect(kpis.totalEstDailyDownloads).toBe(30);
  });

  it('lists each app once and keeps its strongest market', () => {
    expect(segments[segmentKey('all', 'all')].topMomentumMovers).toEqual(['android:vn:a', 'ios:vn:b']);
  });

  it('shows a new release in its biggest market', () => {
    const big = game('android', 'us', 'a', 10);
    big.metrics.estDailyDownloads = 500;
    const [first] = buildSegments([games[1], big], ['us', 'vn'])[segmentKey('all', 'all')].topNewBreakouts;
    expect(first).toBe('android:us:a');
  });

  it('restricts a filtered segment to its platform and country', () => {
    expect(segments[segmentKey('ios', 'vn')].topMomentumMovers).toEqual(['ios:vn:b']);
    expect(segments[segmentKey('ios', 'us')].kpis.totalGamesTracked).toBe(0);
  });
});

describe('history', () => {
  it('stores a carried rating as a gap and replaces a rerun of the same day', () => {
    const history: GameHistoryMap = {};
    const [g] = games;
    appendHistory(history, [g], '2026-12-28', 90);
    appendHistory(history, [{ ...g, ratingsCarried: true }], '2026-12-29', 90);
    appendHistory(history, [{ ...g, ratingsCarried: true }], '2026-12-29', 90);
    expect(history[g.id].map((p) => [p.date, p.ratings])).toEqual([['2026-12-28', 100], ['2026-12-29', 0]]);
  });

  it('shards by store and country', () => {
    expect(historyShard('android:us:com.foo:bar')).toBe('android-us');
  });
});
