import { describe, expect, it } from 'vitest';
import { collectInstallReadings, computeInstallVelocity } from './installs.ts';
import type { GameHistoryPoint } from '../types.ts';

const point = (date: string, maxInstalls?: number): GameHistoryPoint => ({
  date,
  ratings: 0,
  score: 0,
  estDailyDownloads: 0,
  estDailyRevenue: 0,
  maxInstalls,
});

describe('computeInstallVelocity', () => {
  it('averages over the oldest reading in the window, smoothing a one-day jump', () => {
    const readings = [
      { date: '2026-12-25', installs: 6769648 },
      { date: '2026-12-28', installs: 8472348 },
    ];
    expect(computeInstallVelocity(10023287, '2026-12-29', readings)).toEqual({
      installsDaily: 813410,
      installsWindowDays: 4,
    });
  });

  it('ignores readings from today and readings older than 7 days', () => {
    const readings = [
      { date: '2026-12-10', installs: 100 },
      { date: '2026-12-22', installs: 300 },
      { date: '2026-12-29', installs: 900 },
    ];
    expect(computeInstallVelocity(1000, '2026-12-29', readings)).toEqual({
      installsDaily: 100,
      installsWindowDays: 7,
    });
  });

  it('returns null without a current count or an earlier reading', () => {
    const none = { installsDaily: null, installsWindowDays: null };
    expect(computeInstallVelocity(undefined, '2026-12-29', [{ date: '2026-12-28', installs: 5 }])).toEqual(none);
    expect(computeInstallVelocity(1000, '2026-12-29', [])).toEqual(none);
  });
});

describe('collectInstallReadings', () => {
  it('merges countries of the same Android app and skips iOS and empty counts', () => {
    const readings = collectInstallReadings({
      'android:us:com.a': [point('2026-12-28', 200), point('2026-12-29')],
      'android:vn:com.a': [point('2026-12-27', 100), point('2026-12-28', 210)],
      'ios:us:123': [point('2026-12-28', 999)],
    });
    expect([...readings]).toEqual([
      [
        'com.a',
        [
          { date: '2026-12-27', installs: 100 },
          { date: '2026-12-28', installs: 210 },
        ],
      ],
    ]);
  });
});
