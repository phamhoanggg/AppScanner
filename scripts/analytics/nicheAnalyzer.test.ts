import { describe, expect, it } from 'vitest';
import { analyzeNiches } from './nicheAnalyzer.ts';
import type { CrawlerConfig, EnrichedGame } from '../types.ts';

const mockConfig: CrawlerConfig = {
  countries: ['us'],
  chartLimit: 20,
  quickChartLimit: 10,
  nicheSearchLimit: 10,
  quickNicheSearchLimit: 5,
  historyRetentionDays: 90,
  detailFetchConcurrency: 2,
  delayBetweenRequestsMs: 100,
  bigPublishers: ['supercell', 'voodoo'],
  microNiches: [
    { id: 'blue-niche', name: 'Cozy Tidy Puzzle', category: 'Puzzle', keywords: ['cozy', 'tidy'] },
    { id: 'red-niche', name: '4X Strategy SLG', category: 'Strategy', keywords: ['survival', 'war'] },
  ],
};

function makeEnriched(
  id: string,
  nicheId: string,
  opts: {
    bigPub: boolean;
    age: number;
    score: number;
    ratings: number;
    dl: number;
    rev: number;
    vel: number;
  }
): EnrichedGame {
  return {
    id,
    storeId: id,
    platform: 'android',
    country: 'us',
    title: `${nicheId} Game ${id}`,
    developer: opts.bigPub ? 'Supercell' : 'Indie Team',
    icon: '',
    url: 'https://example.com',
    genre: nicheId === 'blue-niche' ? 'Puzzle' : 'Strategy',
    score: opts.score,
    ratings: opts.ratings,
    reviews: 100,
    price: 0,
    free: true,
    offersIAP: true,
    adSupported: true,
    screenshots: [],
    chartRanks: { topGrossing: opts.rev > 10000 ? 20 : undefined },
    matchedNiches: [nicheId],
    firstSeenDate: '2026-12-23',
    lastSeenDate: '2026-12-23',
    metrics: {
      daysSinceRelease: opts.age,
      isNewRelease: opts.age <= 45,
      isBigPublisher: opts.bigPub,
      rankDeltaFree: 5,
      rankDeltaGrossing: null,
      ratingsDelta: opts.vel,
      ratingVelocity: opts.vel,
      estDailyDownloads: opts.dl,
      estDailyRevenue: opts.rev,
      estMonthlyDownloads: opts.dl * 30,
      estMonthlyRevenue: opts.rev * 30,
      momentumScore: 72,
      risingScore: 74,
      popularityScore: 70,
      labels: ['rising'],
      whyDetected: ['Tốc độ +35 ratings/ngày'],
      confidence: 'medium',
      estimationBasis: 'test',
    },
  };
}

describe('analyzeNiches', () => {
  it('scores an indie, newcomer-heavy, quality-gap niche higher in opportunity than an entrenched red ocean', () => {
    const games: EnrichedGame[] = [
      // Blue Ocean niche: high demand, indie studios, fresh games, mediocre ratings (quality gap!)
      makeEnriched('b1', 'blue-niche', { bigPub: false, age: 25, score: 3.9, ratings: 1500, dl: 18000, rev: 12000, vel: 45 }),
      makeEnriched('b2', 'blue-niche', { bigPub: false, age: 40, score: 4.0, ratings: 2200, dl: 14000, rev: 9000, vel: 35 }),
      makeEnriched('b3', 'blue-niche', { bigPub: false, age: 60, score: 3.8, ratings: 1800, dl: 12000, rev: 8000, vel: 28 }),

      // Red Ocean niche: dominated by big studios, very old games, huge rating barriers, high ratings
      makeEnriched('r1', 'red-niche', { bigPub: true, age: 1500, score: 4.7, ratings: 2500000, dl: 20000, rev: 50000, vel: 80 }),
      makeEnriched('r2', 'red-niche', { bigPub: true, age: 1800, score: 4.6, ratings: 1900000, dl: 18000, rev: 40000, vel: 70 }),
      makeEnriched('r3', 'red-niche', { bigPub: true, age: 1200, score: 4.7, ratings: 1200000, dl: 15000, rev: 30000, vel: 60 }),
    ];

    const niches = analyzeNiches(games, mockConfig);
    const blue = niches.find((n) => n.id === 'blue-niche')!;
    const red = niches.find((n) => n.id === 'red-niche')!;

    expect(blue).toBeDefined();
    expect(red).toBeDefined();
    expect(blue.quadrant).toBe('blue_ocean');
    expect(red.quadrant).toBe('red_ocean');
    expect(blue.competitionScore).toBeLessThan(red.competitionScore);
    expect(blue.opportunityScore).toBeGreaterThan(red.opportunityScore);
    expect(blue.indieRatio).toBe(100);
    expect(red.indieRatio).toBe(0);
    expect(blue.qualityGapScore).toBeGreaterThan(red.qualityGapScore);
  });

  it('ignores non-game store categories and genres with too few apps', () => {
    const make = (genre: string, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        ...makeEnriched(`${genre}-${i}`, 'none', { bigPub: false, age: 25, score: 3.9, ratings: 500, dl: 900, rev: 900, vel: 5 }),
        genre,
      }));
    const ids = analyzeNiches([...make('Entertainment', 12), ...make('Trivia', 9), ...make('Word', 10)], mockConfig).map(
      (n) => n.id
    );
    expect(ids).toEqual(['genre-word']);
  });
});
