import type {
  ConfidenceLevel,
  CrawlerConfig,
  EnrichedGame,
  GameHistoryPoint,
  GameMetrics,
  RawGameData,
} from '../types.ts';

const COUNTRY_SCALE: Record<string, { downloadMult: number; revenueMult: number }> = {
  us: { downloadMult: 1.0, revenueMult: 1.0 },
  jp: { downloadMult: 0.45, revenueMult: 0.85 },
  kr: { downloadMult: 0.35, revenueMult: 0.65 },
  gb: { downloadMult: 0.28, revenueMult: 0.3 },
  de: { downloadMult: 0.25, revenueMult: 0.26 },
  vn: { downloadMult: 0.32, revenueMult: 0.08 },
};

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

export function matchMicroNiches(game: RawGameData, config: CrawlerConfig): string[] {
  const haystack = `${game.title} ${game.summary ?? ''} ${game.genre}`.toLowerCase();
  const matched = new Set<string>(game.matchedNiches);

  for (const niche of config.microNiches) {
    if (niche.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      matched.add(niche.id);
    }
  }
  return Array.from(matched);
}

export function estimateGameMetrics(
  game: RawGameData,
  today: string,
  previousPoint: GameHistoryPoint | undefined,
  config: CrawlerConfig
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
    const gapDays = Math.max(1, daysBetween(previousPoint.date, today));
    if (game.chartRanks.topFree && previousPoint.rankFree) {
      rankDeltaFree = previousPoint.rankFree - game.chartRanks.topFree;
    }
    if (game.chartRanks.topGrossing && previousPoint.rankGrossing) {
      rankDeltaGrossing = previousPoint.rankGrossing - game.chartRanks.topGrossing;
    }
    if (game.ratings >= previousPoint.ratings) {
      ratingsDelta = Math.round(((game.ratings - previousPoint.ratings) / gapDays) * 10) / 10;
    }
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

  if (ratingsDelta !== null && ratingsDelta > 0) {
    signals.push({
      value: Math.round(ratingsDelta * ratingToInstallMult),
      weight: 0.5,
      label: `Rating velocity (+${ratingsDelta}/ngày)`,
    });
  } else if (ageNormalizedVelocity > 0) {
    signals.push({
      value: Math.round(ageNormalizedVelocity * ratingToInstallMult * 0.75),
      weight: 0.35,
      label: `Tuổi game & tổng rating`,
    });
  }

  if (game.minInstalls && daysSinceRelease) {
    const avgDailyInstalls = Math.round(game.minInstalls / Math.max(7, daysSinceRelease));
    signals.push({
      value: avgDailyInstalls,
      weight: 0.3,
      label: `Google Play installs (${game.minInstalls.toLocaleString()}+)`,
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
    const baseArpdau = getGenreArpdau(game.genre);
    const countryRevFactor = getCountryScale(game.country).revenueMult;
    const monetizationMult =
      game.price > 0
        ? game.price * 0.7 // paid app upfront
        : (game.offersIAP ? 1.0 : 0.35) + (game.adSupported ? 0.35 : 0);

    // Heuristic: active daily players ~ 3.5x daily downloads for steady mobile games
    const estDau = estDailyDownloads * (isNewRelease ? 2.2 : 3.8);
    estDailyRevenue = Math.max(
      5,
      Math.round(
        game.price > 0
          ? estDailyDownloads * game.price * 0.7
          : estDau * baseArpdau * monetizationMult * Math.max(0.25, countryRevFactor)
      )
    );
    revenueBasis = `ARPDAU thể loại ${game.genre} + mô hình ${game.offersIAP ? 'IAP' : ''}${game.adSupported ? '+Ads' : ''}`;
    confidence = game.chartRanks.topFree || previousPoint ? 'medium' : 'low';
  }

  // --- Momentum Score (0-100) ---
  let momentum = 20;
  // Chart presence
  if (game.chartRanks.topFree) {
    momentum += Math.max(5, 32 - game.chartRanks.topFree * 0.65);
  }
  if (game.chartRanks.topGrossing) {
    momentum += Math.max(5, 25 - game.chartRanks.topGrossing * 0.5);
  }
  // Rank climbs
  if (rankDeltaFree && rankDeltaFree > 0) {
    momentum += Math.min(25, rankDeltaFree * 1.8);
  }
  if (rankDeltaGrossing && rankDeltaGrossing > 0) {
    momentum += Math.min(20, rankDeltaGrossing * 1.6);
  }
  // Rating velocity (log scale)
  if (ratingVelocity > 0) {
    momentum += Math.min(25, Math.log10(ratingVelocity + 1) * 11);
  }
  // New breakout bonus
  if (isNewRelease && ratingVelocity >= 5) {
    momentum += 12;
  }

  const momentumScore = Math.max(1, Math.min(100, Math.round(momentum)));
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
  return rawGames.map((raw) => {
    const enrichedRaw: RawGameData = {
      ...raw,
      matchedNiches: matchMicroNiches(raw, config),
    };
    const history = historyMap[raw.id] ?? [];
    const previousPoint = history.length > 0 ? history[history.length - 1] : undefined;
    const prevNotToday =
      previousPoint && previousPoint.date === today
        ? history.length > 1
          ? history[history.length - 2]
          : undefined
        : previousPoint;

    const metrics = estimateGameMetrics(enrichedRaw, today, prevNotToday, config);
    const firstSeenDate = history.length > 0 ? history[0].date : today;

    return {
      ...enrichedRaw,
      metrics,
      firstSeenDate,
      lastSeenDate: today,
    };
  });
}
