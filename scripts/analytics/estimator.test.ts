import { describe, expect, it } from 'vitest';
import { estimateGameMetrics } from './estimator.ts';
import type { CrawlerConfig, GameHistoryPoint, RawGameData } from '../types.ts';

const mockConfig: CrawlerConfig = {
  countries: ['us'],
  chartLimit: 20,
  quickChartLimit: 10,
  nicheSearchLimit: 10,
  quickNicheSearchLimit: 5,
  historyRetentionDays: 90,
  detailFetchConcurrency: 2,
  delayBetweenRequestsMs: 100,
  bigPublishers: ['voodoo', 'supercell'],
  microNiches: [
    { id: 'screw-puzzle', name: 'Screw Puzzle', category: 'Puzzle', keywords: ['screw', 'bolt'] },
  ],
};

function makeGame(overrides: Partial<RawGameData> = {}): RawGameData {
  return {
    id: 'android:us:com.indie.screw',
    storeId: 'com.indie.screw',
    platform: 'android',
    country: 'us',
    title: 'Super Screw Jam',
    developer: 'Tiny Indie Studio',
    icon: '',
    url: 'https://play.google.com/store/apps/details?id=com.indie.screw',
    genre: 'Puzzle',
    score: 4.5,
    ratings: 1200,
    reviews: 300,
    price: 0,
    free: true,
    offersIAP: true,
    adSupported: true,
    minInstalls: 100000,
    released: '2026-12-01',
    screenshots: [],
    chartRanks: { topFree: 12 },
    matchedNiches: ['screw-puzzle'],
    ...overrides,
  };
}

describe('estimateGameMetrics', () => {
  it('computes cold-start estimates and detects new release + indie studio', () => {
    const metrics = estimateGameMetrics(makeGame(), '2026-12-23', undefined, mockConfig);

    expect(metrics.daysSinceRelease).toBe(22);
    expect(metrics.isNewRelease).toBe(true);
    expect(metrics.isBigPublisher).toBe(false);
    expect(metrics.estDailyDownloads).toBeGreaterThan(1000);
    expect(metrics.estDailyRevenue).toBeGreaterThan(0);
    expect(metrics.momentumScore).toBeGreaterThan(50);
    expect(metrics.risingScore).toBeGreaterThan(50);
    expect(metrics.popularityScore).toBeGreaterThan(50);
    expect(metrics.labels).toContain('new_release');
    expect(metrics.labels).toContain('breakout_candidate');
    expect(metrics.whyDetected.length).toBeGreaterThan(0);
    expect(metrics.confidence).toBe('medium');
  });

  it('computes rankDelta, ratingsDelta, and high confidence when previous snapshot & grossing exist', () => {
    const prev: GameHistoryPoint = {
      date: '2026-12-22',
      rankFree: 25,
      rankGrossing: 40,
      ratings: 1000,
      score: 4.4,
      estDailyDownloads: 5000,
      estDailyRevenue: 10000,
    };
    const game = makeGame({
      developer: 'Supercell',
      ratings: 1150,
      chartRanks: { topFree: 10, topGrossing: 28 },
    });

    const metrics = estimateGameMetrics(game, '2026-12-23', prev, mockConfig);

    expect(metrics.isBigPublisher).toBe(true);
    expect(metrics.rankDeltaFree).toBe(15);
    expect(metrics.rankDeltaGrossing).toBe(12);
    expect(metrics.ratingsDelta).toBe(150);
    expect(metrics.confidence).toBe('high');
    expect(metrics.estDailyRevenue).toBeGreaterThan(15000);
  });
});
