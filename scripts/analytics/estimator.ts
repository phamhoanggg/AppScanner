import type {
  ConfidenceLevel,
  CrawlerConfig,
  EnrichedGame,
  GameHistoryPoint,
  GameLabel,
  GameMetrics,
  RawGameData,
} from '../types.ts';
import { collectInstallReadings, computeInstallVelocity } from './installs.ts';

const COUNTRY_SCALE: Record<string, { downloadMult: number; revenueMult: number }> = {
  us: { downloadMult: 1.0, revenueMult: 1.0 },
  jp: { downloadMult: 0.45, revenueMult: 0.85 },
  kr: { downloadMult: 0.35, revenueMult: 0.65 },
  gb: { downloadMult: 0.28, revenueMult: 0.3 },
  de: { downloadMult: 0.25, revenueMult: 0.26 },
  ca: { downloadMult: 0.14, revenueMult: 0.16 },
  au: { downloadMult: 0.11, revenueMult: 0.14 },
  vn: { downloadMult: 0.32, revenueMult: 0.08 },
  ph: { downloadMult: 0.28, revenueMult: 0.05 },
  id: { downloadMult: 0.48, revenueMult: 0.07 },
};

/**
 * Google Play exposes ratings and installs as WORLDWIDE totals, identical in every storefront, while the
 * App Store reports them per country. Android signals derived from those totals must therefore be scaled
 * down to one market. These are rough shares of worldwide Google Play game downloads (assumptions, not
 * measured data) and are only used when the game has no download-chart rank in that country.
 */
const ANDROID_GLOBAL_SHARE: Record<string, number> = {
  us: 0.05,
  vn: 0.028,
  ph: 0.025,
  ca: 0.006,
  id: 0.065,
  de: 0.012,
  gb: 0.01,
  jp: 0.008,
  kr: 0.008,
  au: 0.003,
};
const DEFAULT_ANDROID_GLOBAL_SHARE = 0.01;

/** Store charts are crawled down to this rank; a game missing from a chart sits below it. */
const CHART_DEPTH = 100;

// Approximate FX rates to convert local store currency -> USD
export const FX_TO_USD: Record<string, number> = {
  us: 1,
  ca: 0.72,
  gb: 1.27,
  au: 0.65,
  de: 1.08,
  jp: 0.0065,
  kr: 0.00072,
  ph: 0.017,
  vn: 0.000039,
  id: 0.000062,
};

export function convertPriceToUsd(localPrice: number, country: string): number {
  if (!Number.isFinite(localPrice) || localPrice <= 0) return 0;
  const fx = FX_TO_USD[country.toLowerCase()] ?? 0.5;
  const usd = localPrice * fx;
  // Guard against malformed store prices or unmapped hyper-inflated currencies
  return Number(Math.min(60, Math.max(0, usd)).toFixed(2));
}

const SOFT_LAUNCH_COUNTRIES = new Set(['ca', 'ph', 'au', 'id', 'nz']);

const GENRE_ARPDAU_USD: Record<string, number> = {
  'role playing': 0.55,
  strategy: 0.6,
  casino: 0.75,
  card: 0.32,
  simulation: 0.26,
  adventure: 0.28,
  action: 0.24,
  puzzle: 0.22,
  casual: 0.18,
  board: 0.2,
  racing: 0.16,
  sports: 0.3,
  arcade: 0.12,
  word: 0.14,
  trivia: 0.14,
};

function getCountryScale(country: string) {
  return COUNTRY_SCALE[country.toLowerCase()] ?? { downloadMult: 0.25, revenueMult: 0.15 };
}

function getGenreArpdau(genre: string): number {
  const lower = genre.toLowerCase();
  for (const [key, val] of Object.entries(GENRE_ARPDAU_USD)) {
    if (lower.includes(key)) return val;
  }
  return 0.18;
}

/** Merges the store-specific spellings of a genre ("Role-Playing", "Roleplaying") into one. */
export function normalizeGenre(genre: string): string {
  const trimmed = (genre || '').trim();
  return /^role[\s-]?playing$/i.test(trimmed) ? 'Role Playing' : trimmed || 'Games';
}

export function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA).getTime();
  const b = new Date(dateB).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / (1000 * 60 * 60 * 24)));
}

/**
 * Power-law estimate of daily downloads from Top Free rank in US baseline.
 * Rank #1 ~ 95,000/day, Rank #10 ~ 24,000/day, Rank #50 ~ 6,500/day, Rank #100 ~ 3,500/day.
 */
export function estimateDownloadsFromRank(rank: number, platform: 'android' | 'ios', country: string): number {
  const scale = getCountryScale(country).downloadMult;
  const platformMult = platform === 'android' ? 1.15 : 1.0;
  const base = 95000 / Math.pow(Math.max(1, rank), 0.68);
  return Math.round(base * scale * platformMult);
}

/**
 * Power-law estimate of daily gross revenue (USD) from Top Grossing rank in US baseline.
 * Rank #1 ~ $320k/day, Rank #10 ~ $78k/day, Rank #50 ~ $18k/day, Rank #100 ~ $9.5k/day.
 */
export function estimateRevenueFromGrossingRank(rank: number, platform: 'android' | 'ios', country: string): number {
  const scale = getCountryScale(country).revenueMult;
  const platformMult = platform === 'ios' ? 1.2 : 0.9;
  const base = 300000 / Math.pow(Math.max(1, rank), 0.75);
  return Math.round(base * scale * platformMult);
}

export function isBigPublisher(developer: string, config: CrawlerConfig): boolean {
  const lower = developer.toLowerCase();
  return config.bigPublishers.some((pub) => lower.includes(pub.toLowerCase()));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeWordMatch(text: string, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return false;
  // Require strict word boundaries so "uno" never matches "Toon", "sort" never matches "resort", etc.
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}($|[^a-z0-9])`, 'i');
  return pattern.test(text);
}

/**
 * Clean, strict niche assignment:
 * - Never trusts raw search-result association blindly.
 * - Matches using whole-word boundaries on title (1 hit sufficient) OR summary (requires >= 2 distinct hits
 *   or 1 multi-word phrase hit), with basic genre sanity check.
 */
export function matchMicroNiches(game: RawGameData, config: CrawlerConfig): string[] {
  const titleText = (game.title || '').toLowerCase();
  const summaryText = (game.summary || '').toLowerCase();
  const matched = new Set<string>();

  for (const niche of config.microNiches) {
    let titleHit = false;
    let summaryHits = 0;
    let multiWordSummaryHit = false;

    for (const kw of niche.keywords) {
      if (hasWholeWordMatch(titleText, kw)) {
        titleHit = true;
        break;
      }
      if (summaryText && hasWholeWordMatch(summaryText, kw)) {
        summaryHits++;
        if (kw.trim().includes(' ')) {
          multiWordSummaryHit = true;
        }
      }
    }

    if (titleHit || multiWordSummaryHit || summaryHits >= 2) {
      matched.add(niche.id);
    }
  }
  return Array.from(matched);
}

export function estimateGameMetrics(
  game: RawGameData,
  today: string,
  previousPoint: GameHistoryPoint | undefined,
  config: CrawlerConfig,
  /** Latest earlier point with a real rating count. Differs from previousPoint after a failed crawl. */
  ratingBaseline: GameHistoryPoint | null = previousPoint ?? null
): GameMetrics {
  const daysSinceRelease = game.released ? Math.max(1, daysBetween(game.released, today)) : null;
  const isNewRelease =
    (daysSinceRelease !== null && daysSinceRelease <= 45) ||
    game.chartRanks.topNewFree !== undefined;
  const bigPub = isBigPublisher(game.developer, config);

  let rankDeltaFree: number | null = game.appBrainDeltaFree ?? null;
  let rankDeltaGrossing: number | null = null;
  let ratingsDelta: number | null = null;

  if (previousPoint) {
    if (game.chartRanks.topFree && previousPoint.rankFree) {
      rankDeltaFree = previousPoint.rankFree - game.chartRanks.topFree;
    }
    if (game.chartRanks.topGrossing && previousPoint.rankGrossing) {
      rankDeltaGrossing = previousPoint.rankGrossing - game.chartRanks.topGrossing;
    }
  }

  // A stored rating count of 0 means the detail request failed that day, so it is never a valid baseline:
  // comparing against it would count the whole lifetime total as a single day's growth.
  if (ratingBaseline && ratingBaseline.ratings > 0 && game.ratings >= ratingBaseline.ratings) {
    const gapDays = Math.max(1, daysBetween(ratingBaseline.date, today));
    ratingsDelta = Math.round(((game.ratings - ratingBaseline.ratings) / gapDays) * 10) / 10;
  }

  // Age-normalized rating velocity (works even on Day 1 cold start!)
  const ageNormalizedVelocity =
    daysSinceRelease !== null && game.ratings > 0
      ? Number((game.ratings / Math.max(1, daysSinceRelease)).toFixed(2))
      : game.ratings > 0
        ? Number((game.ratings / 365).toFixed(2))
        : 0;

  const ratingVelocity =
    ratingsDelta !== null && ratingsDelta > 0
      ? ratingsDelta
      : ageNormalizedVelocity;

  // --- Estimate Daily Downloads ---
  const ratingToInstallMult = game.platform === 'android' ? 58 : 42;
  const hasDownloadRank = Boolean(
    game.chartRanks.topFree || game.chartRanks.topNewFree || game.chartRanks.topPaid
  );
  // iOS ratings are per country and can be combined with the rank. Android totals are worldwide: a local
  // chart rank is the better signal when there is one, otherwise only this market's share is used.
  const usesGlobalTotals = game.platform === 'android';
  const useVolumeSignals = !usesGlobalTotals || !hasDownloadRank;
  const marketShare = usesGlobalTotals
    ? (ANDROID_GLOBAL_SHARE[game.country.toLowerCase()] ?? DEFAULT_ANDROID_GLOBAL_SHARE)
    : 1;
  const shareNote = usesGlobalTotals ? ` toàn cầu × ${(marketShare * 100).toFixed(1)}%` : '';
  const signals: { value: number; weight: number; label: string }[] = [];

  if (game.chartRanks.topFree) {
    signals.push({
      value: estimateDownloadsFromRank(game.chartRanks.topFree, game.platform, game.country),
      weight: 0.65,
      label: `Top Free #${game.chartRanks.topFree}`,
    });
  } else if (game.chartRanks.topNewFree) {
    signals.push({
      value: Math.round(estimateDownloadsFromRank(game.chartRanks.topNewFree, game.platform, game.country) * 0.45),
      weight: 0.55,
      label: `AppBrain Top New #${game.chartRanks.topNewFree}`,
    });
  } else if (game.chartRanks.topPaid) {
    signals.push({
      value: Math.round(estimateDownloadsFromRank(game.chartRanks.topPaid, game.platform, game.country) * 0.12),
      weight: 0.6,
      label: `Top Paid #${game.chartRanks.topPaid}`,
    });
  }

  if (useVolumeSignals && ratingsDelta !== null && ratingsDelta > 0) {
    signals.push({
      value: Math.round(ratingsDelta * ratingToInstallMult * marketShare),
      weight: 0.5,
      label: `Rating velocity (+${ratingsDelta}/ngày${shareNote})`,
    });
  } else if (useVolumeSignals && ageNormalizedVelocity > 0) {
    signals.push({
      value: Math.round(ageNormalizedVelocity * ratingToInstallMult * 0.75 * marketShare),
      weight: 0.35,
      label: `Tuổi game & tổng rating${shareNote}`,
    });
  }

  if (useVolumeSignals && game.minInstalls && daysSinceRelease) {
    const avgDailyInstalls = Math.round(game.minInstalls / Math.max(7, daysSinceRelease));
    signals.push({
      value: Math.round(avgDailyInstalls * marketShare),
      weight: 0.3,
      label: `Google Play installs (${game.minInstalls.toLocaleString('en-US')}+${shareNote})`,
    });
  }

  let estDailyDownloads = 150;
  if (signals.length > 0) {
    const totalWeight = signals.reduce((acc, s) => acc + s.weight, 0);
    estDailyDownloads = Math.max(
      25,
      Math.round(signals.reduce((acc, s) => acc + s.value * s.weight, 0) / totalWeight)
    );
  }

  // Not in the Top Free chart: it cannot out-download the last game that is in it.
  if (!hasDownloadRank) {
    estDailyDownloads = Math.min(
      estDailyDownloads,
      estimateDownloadsFromRank(CHART_DEPTH, game.platform, game.country)
    );
  }

  // --- Estimate Daily Revenue (USD) ---
  let estDailyRevenue = 0;
  let revenueBasis = '';
  let confidence: ConfidenceLevel = 'low';

  if (game.chartRanks.topGrossing) {
    estDailyRevenue = estimateRevenueFromGrossingRank(
      game.chartRanks.topGrossing,
      game.platform,
      game.country
    );
    revenueBasis = `Top Grossing #${game.chartRanks.topGrossing}`;
    confidence = previousPoint ? 'high' : 'medium';
  } else {
    const priceUsd = convertPriceToUsd(game.price, game.country);
    const baseArpdau = getGenreArpdau(game.genre);
    const countryRevFactor = getCountryScale(game.country).revenueMult;
    const monetizationMult =
      priceUsd > 0
        ? 1.0
        : (game.offersIAP ? 1.0 : 0.35) + (game.adSupported ? 0.35 : 0);

    // Heuristic: active daily players ~ 3.5x daily downloads for steady mobile games
    const estDau = estDailyDownloads * (isNewRelease ? 2.2 : 3.8);
    estDailyRevenue = Math.max(
      5,
      Math.round(
        priceUsd > 0
          ? estDailyDownloads * priceUsd * 0.7
          : estDau * baseArpdau * monetizationMult * Math.max(0.25, countryRevFactor)
      )
    );
    // Same reasoning as downloads: not in Top Grossing means earning less than the last game in it.
    estDailyRevenue = Math.min(
      estDailyRevenue,
      estimateRevenueFromGrossingRank(CHART_DEPTH, game.platform, game.country)
    );
    revenueBasis =
      priceUsd > 0
        ? `Paid ($${priceUsd.toFixed(2)} USD quy đổi từ ${game.country.toUpperCase()})`
        : `ARPDAU thể loại ${game.genre} + mô hình ${game.offersIAP ? 'IAP' : ''}${game.adSupported ? '+Ads' : ''}`;
    const hasLocalEvidence = usesGlobalTotals
      ? hasDownloadRank
      : Boolean(game.chartRanks.topFree || previousPoint);
    confidence = hasLocalEvidence ? 'medium' : 'low';
  }

  // --- Separate Popularity Score (Scale) vs Rising Score (Velocity/Change) ---
  let popularity = 15;
  if (game.chartRanks.topFree) {
    popularity += Math.max(8, 42 - game.chartRanks.topFree * 0.75);
  }
  if (game.chartRanks.topGrossing) {
    popularity += Math.max(8, 38 - game.chartRanks.topGrossing * 0.65);
  }
  if (estDailyDownloads > 0) {
    popularity += Math.min(25, Math.log10(estDailyDownloads + 10) * 5);
  }
  if (game.ratings > 0) {
    popularity += Math.min(15, Math.log10(game.ratings + 1) * 2.5);
  }
  const popularityScore = Math.max(1, Math.min(100, Math.round(popularity)));

  let rising = 15;
  if (rankDeltaFree && rankDeltaFree > 0) {
    rising += Math.min(35, rankDeltaFree * 2.2);
  }
  if (rankDeltaGrossing && rankDeltaGrossing > 0) {
    rising += Math.min(28, rankDeltaGrossing * 2.0);
  }
  if (ratingVelocity > 0) {
    rising += Math.min(35, Math.log10(ratingVelocity + 1) * 14);
  }
  if (game.chartRanks.topNewFree !== undefined) {
    rising += Math.max(10, 30 - game.chartRanks.topNewFree * 0.8);
  }
  if (isNewRelease && ratingVelocity >= 5) {
    rising += 14;
  }
  if (isNewRelease && game.chartRanks.topFree && game.chartRanks.topFree <= 30) {
    rising += Math.max(6, 18 - game.chartRanks.topFree * 0.4);
  }
  const risingScore = Math.max(1, Math.min(100, Math.round(rising)));

  // Overall Momentum blend
  const momentumScore = Math.max(
    1,
    Math.min(100, Math.round(risingScore * 0.55 + popularityScore * 0.45))
  );

  // --- Independent Labels + Anti-False-Positive Rules + Why Detected ---
  const labels: GameLabel[] = [];
  const whyDetected: string[] = [];
  let independentPositiveSignals = 0;

  if ((daysSinceRelease !== null && daysSinceRelease <= 30) || game.chartRanks.topNewFree !== undefined) {
    labels.push('new_release');
    independentPositiveSignals++;
    if (game.chartRanks.topNewFree !== undefined) {
      whyDetected.push(`AppBrain Top New #${game.chartRanks.topNewFree}`);
    } else if (daysSinceRelease !== null) {
      whyDetected.push(
        SOFT_LAUNCH_COUNTRIES.has(game.country.toLowerCase())
          ? `Soft-launch ${game.country.toUpperCase()} (${daysSinceRelease}d)`
          : `Mới ra mắt ${daysSinceRelease} ngày`
      );
    }
  }

  if (rankDeltaFree && rankDeltaFree >= 3) {
    independentPositiveSignals++;
    whyDetected.push(`Tăng +${rankDeltaFree} bậc Top Free`);
  }
  if (rankDeltaGrossing && rankDeltaGrossing >= 3) {
    independentPositiveSignals++;
    whyDetected.push(`Tăng +${rankDeltaGrossing} bậc Top Grossing`);
  }
  if (ratingVelocity >= 15) {
    independentPositiveSignals++;
    whyDetected.push(`Tốc độ +${ratingVelocity.toFixed(0)} ratings/ngày`);
  }
  if (game.chartRanks.topFree && game.chartRanks.topFree <= 20) {
    whyDetected.push(`Top Free #${game.chartRanks.topFree}`);
  }
  if (game.chartRanks.topGrossing && game.chartRanks.topGrossing <= 25) {
    whyDetected.push(`Top Grossing #${game.chartRanks.topGrossing}`);
  }

  const hasRisingSignal =
    (rankDeltaFree !== null && rankDeltaFree >= 3) ||
    (rankDeltaGrossing !== null && rankDeltaGrossing >= 3) ||
    ratingVelocity >= 15 ||
    (game.chartRanks.topNewFree !== undefined && game.chartRanks.topNewFree <= 20);

  if (risingScore >= 58 && hasRisingSignal) {
    labels.push('rising');
  }

  if (popularityScore >= 68 || (game.chartRanks.topFree ?? 999) <= 15 || (game.chartRanks.topGrossing ?? 999) <= 20) {
    labels.push('trending');
  }

  // Breakout Candidate requires >= 2 independent signals & not an entrenched > 180d giant
  const isNotEntrenched = daysSinceRelease === null || daysSinceRelease <= 180;
  if (independentPositiveSignals >= 2 && risingScore >= 60 && isNotEntrenched) {
    labels.push('breakout_candidate');
  }

  if (popularityScore >= 72 && daysSinceRelease !== null && daysSinceRelease > 180) {
    labels.push('stable_hit');
  }

  if (isNewRelease && confidence === 'low' && !labels.includes('breakout_candidate')) {
    labels.push('early_watch');
  }

  if (whyDetected.length === 0) {
    whyDetected.push(
      game.matchedNiches.length > 0
        ? `Khớp ngách ${game.matchedNiches[0]}`
        : `Est. ${estDailyDownloads.toLocaleString()} tải/ngày`
    );
  }

  const estimationBasis = [
    ...signals.map((s) => s.label),
    revenueBasis,
  ]
    .filter(Boolean)
    .join(' • ');

  return {
    daysSinceRelease,
    isNewRelease,
    isBigPublisher: bigPub,
    rankDeltaFree,
    rankDeltaGrossing,
    ratingsDelta,
    ratingVelocity: Number(ratingVelocity.toFixed(1)),
    estDailyDownloads,
    estDailyRevenue,
    estMonthlyDownloads: estDailyDownloads * 30,
    estMonthlyRevenue: estDailyRevenue * 30,
    momentumScore,
    risingScore,
    popularityScore,
    labels,
    whyDetected: whyDetected.slice(0, 3),
    confidence,
    estimationBasis,
  };
}

export function enrichGames(
  rawGames: RawGameData[],
  today: string,
  historyMap: Record<string, GameHistoryPoint[]>,
  config: CrawlerConfig
): EnrichedGame[] {
  const installReadings = collectInstallReadings(historyMap);
  return rawGames.map((raw) => {
    const history = historyMap[raw.id] ?? [];
    const past = history.filter((p) => p.date < today);
    const previousPoint = past[past.length - 1];
    const rated = past.filter((p) => p.ratings > 0);
    const lastRated = rated[rated.length - 1];

    // Today's detail request failed but we already know this game: carry the last real values forward.
    const ratingsCarried = raw.ratings === 0 && lastRated !== undefined;
    const enrichedRaw: RawGameData = {
      ...raw,
      genre: normalizeGenre(raw.genre),
      ratings: ratingsCarried ? lastRated.ratings : raw.ratings,
      score: ratingsCarried && raw.score === 0 ? lastRated.score : raw.score,
      ratingsCarried: ratingsCarried || undefined,
      matchedNiches: matchMicroNiches(raw, config),
    };

    // With carried values there is no growth to measure today, so fall back to the age-based velocity.
    const ratingBaseline = ratingsCarried ? null : (lastRated ?? null);
    const metrics = estimateGameMetrics(enrichedRaw, today, previousPoint, config, ratingBaseline);
    const firstSeenDate = history.length > 0 ? history[0].date : today;

    return {
      ...enrichedRaw,
      metrics: {
        ...metrics,
        ...computeInstallVelocity(raw.maxInstalls, today, installReadings.get(raw.storeId)),
      },
      firstSeenDate,
      lastSeenDate: today,
    };
  });
}
