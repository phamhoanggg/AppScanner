import type {
  CrawlerConfig,
  EnrichedGame,
  NicheMetrics,
  NicheQuadrant,
} from '../types.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'game', 'games', 'free', 'play', 'new', 'best',
  'your', 'you', 'from', 'that', 'this', 'fun', 'super', 'pro', '2024', '2025',
  '2026', 'mobile', 'online', 'offline', 'lite', 'edition', 'simulator', 'world',
  'master', 'king', 'hero', 'heroes', 'battle', 'quest', 'legend', 'legends',
]);

/** App-store categories that are not game genres; apps filed there say nothing about a game niche. */
const NON_GAME_GENRES = new Set([
  'games', 'other', 'entertainment', 'lifestyle', 'utilities', 'productivity', 'finance', 'reference',
  'education', 'health & fitness', 'books', 'food & drink', 'photo & video', 'social networking',
  'shopping', 'travel', 'news', 'business', 'medical', 'navigation', 'weather', 'graphics & design',
]);

/** Below this many apps a genre's averages are noise, not a market signal. */
const MIN_GENRE_SAMPLE = 10;

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function extractEmergingKeywords(games: EnrichedGame[]): string[] {
  const counts = new Map<string, number>();
  // Focus on newer or high-momentum titles
  const target = games.filter(
    (g) => (g.metrics.daysSinceRelease !== null && g.metrics.daysSinceRelease <= 180) || g.metrics.momentumScore >= 60
  );
  const pool = target.length >= 3 ? target : games;

  for (const g of pool) {
    const words = g.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
    const unique = new Set(words);
    for (const w of unique) {
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word);
}

function classifyQuadrant(
  demand: number,
  competition: number,
  newcomerRate: number,
  activeClones: number
): NicheQuadrant {
  // Crowded clone-heavy niches (>8 active competing games) can never be "Blue Ocean"
  if (demand >= 55 && competition <= 45 && activeClones <= 8) return 'blue_ocean';
  if (demand >= 42 && competition <= 60 && newcomerRate >= 25) return 'rising_trend';
  if (demand >= 50 && (competition > 45 || activeClones > 8)) return 'red_ocean';
  return 'low_potential';
}

function computeNicheMetrics(
  id: string,
  name: string,
  category: string,
  type: 'micro_niche' | 'genre',
  keywords: string[],
  games: EnrichedGame[]
): NicheMetrics {
  const uniqueByStore = new Map<string, EnrichedGame>();
  for (const g of games) {
    // Deduplicate same storeId across countries by keeping highest momentum entry
    const dedupKey = `${g.platform}:${g.storeId}`;
    const prev = uniqueByStore.get(dedupKey);
    if (!prev || g.metrics.momentumScore > prev.metrics.momentumScore) {
      uniqueByStore.set(dedupKey, g);
    }
  }

  const deduped = Array.from(uniqueByStore.values());
  const gameCount = deduped.length;

  const gamesWithAge = deduped.filter((g) => g.metrics.daysSinceRelease !== null);
  const newcomers = gamesWithAge.filter((g) => (g.metrics.daysSinceRelease ?? 9999) <= 90);
  const newcomerCount = newcomers.length;
  // Compute newcomerRate ONLY over games with known release dates (avoid skew from missing Android dates)
  const newcomerRate =
    gamesWithAge.length >= 2 ? Math.round((newcomerCount / gamesWithAge.length) * 100) : 0;

  const bigPubCount = deduped.filter((g) => g.metrics.isBigPublisher).length;
  const bigPublisherRatio = gameCount > 0 ? Math.round((bigPubCount / gameCount) * 100) : 0;
  const indieRatio = 100 - bigPublisherRatio;

  const ratedGames = deduped.filter((g) => g.score > 0);
  const avgRating =
    ratedGames.length > 0
      ? Number((ratedGames.reduce((s, g) => s + g.score, 0) / ratedGames.length).toFixed(2))
      : 0;

  const avgAgeDays =
    gamesWithAge.length > 0
      ? Math.round(
          gamesWithAge.reduce((s, g) => s + (g.metrics.daysSinceRelease ?? 365), 0) / gamesWithAge.length
        )
      : 365;

  const totalEstDailyDownloads = deduped.reduce((s, g) => s + g.metrics.estDailyDownloads, 0);
  const totalEstDailyRevenue = deduped.reduce((s, g) => s + g.metrics.estDailyRevenue, 0);
  const avgRatingVelocity =
    gameCount > 0
      ? Number((deduped.reduce((s, g) => s + g.metrics.ratingVelocity, 0) / gameCount).toFixed(1))
      : 0;

  const grossingGames = deduped.filter((g) => g.chartRanks.topGrossing !== undefined);
  const grossingPresenceRate = gameCount > 0 ? Math.round((grossingGames.length / gameCount) * 100) : 0;

  // --- Demand Score (0-100) ---
  const dlLogScore = Math.min(45, Math.log10(totalEstDailyDownloads + 10) * 8.5);
  const revLogScore = Math.min(30, Math.log10(totalEstDailyRevenue + 10) * 6.0);
  const velScore = Math.min(15, Math.log10(avgRatingVelocity + 1) * 7.5);
  const grossingBonus = Math.min(10, grossingPresenceRate * 0.25);
  const demandScore = clamp(dlLogScore + revLogScore + velScore + grossingBonus);

  // --- Competition Score (0-100, lower = easier to enter) ---
  // 1. Active clone saturation / crowding (0-32): high when many clones compete for the same niche
  const activeClones = deduped.filter(
    (g) => g.ratings >= 2000 || g.metrics.estDailyDownloads >= 1000
  ).length;
  const crowdingPenalty = Math.min(32, activeClones * 2.4 + Math.max(0, gameCount - 6) * 0.9);
  // 2. Big publisher share (0-28)
  const bigPubPenalty = bigPublisherRatio * 0.28;
  // 3. Rating count barrier of top 5 games (0-25)
  const top5 = [...deduped].sort((a, b) => b.ratings - a.ratings).slice(0, 5);
  const avgTop5Ratings =
    top5.length > 0 ? top5.reduce((s, g) => s + g.ratings, 0) / top5.length : 0;
  const barrierPenalty = Math.min(25, Math.log10(avgTop5Ratings + 1) * 4.2);
  // 4. Incumbent age barrier (0-15)
  const agePenalty = Math.min(15, (avgAgeDays / 1200) * 15);
  const competitionScore = clamp(crowdingPenalty + bigPubPenalty + barrierPenalty + agePenalty);

  // --- Quality Gap Score (0-100) ---
  const qualityGapScore =
    avgRating > 0 ? clamp(((4.75 - avgRating) / 1.35) * 100) : 40;

  // --- Opportunity Score (0-100) with contrast stretch so niches clearly separate ---
  const rawOpportunity =
    0.38 * demandScore +
    0.34 * (100 - competitionScore) +
    0.16 * newcomerRate +
    0.12 * qualityGapScore;
  const opportunityScore = clamp(50 + (rawOpportunity - 50) * 1.45, 5, 98);

  const quadrant = classifyQuadrant(demandScore, competitionScore, newcomerRate, activeClones);

  const topGameIds = [...deduped]
    .sort((a, b) => b.metrics.momentumScore - a.metrics.momentumScore)
    .slice(0, 8)
    .map((g) => g.id);

  const breakoutNewcomerIds = [...newcomers]
    .sort((a, b) => b.metrics.ratingVelocity - a.metrics.ratingVelocity)
    .slice(0, 5)
    .map((g) => g.id);

  const sampleComplaints = deduped
    .flatMap((g) => g.sampleComplaints ?? [])
    .slice(0, 6);

  return {
    id,
    name,
    category,
    type,
    keywords,
    gameCount,
    newcomerCount,
    newcomerRate,
    indieRatio,
    bigPublisherRatio,
    avgRating,
    avgAgeDays,
    totalEstDailyDownloads,
    totalEstDailyRevenue,
    avgRatingVelocity,
    grossingPresenceRate,
    demandScore,
    competitionScore,
    qualityGapScore,
    opportunityScore,
    quadrant,
    topGameIds,
    breakoutNewcomerIds,
    sampleComplaints,
    emergingKeywords: extractEmergingKeywords(deduped),
  };
}

export function analyzeNiches(games: EnrichedGame[], config: CrawlerConfig): NicheMetrics[] {
  const results: NicheMetrics[] = [];

  // 1. Micro-niches from config
  for (const niche of config.microNiches) {
    const matched = games.filter((g) => g.matchedNiches.includes(niche.id));
    if (matched.length >= 2) {
      results.push(
        computeNicheMetrics(
          niche.id,
          niche.name,
          niche.category,
          'micro_niche',
          niche.keywords,
          matched
        )
      );
    }
  }

  // 2. Broad genres (auto-grouped from crawled games)
  const byGenre = new Map<string, EnrichedGame[]>();
  for (const g of games) {
    const genre = (g.genre || 'Other').trim();
    if (NON_GAME_GENRES.has(genre.toLowerCase())) continue;
    const list = byGenre.get(genre) ?? [];
    list.push(g);
    byGenre.set(genre, list);
  }

  for (const [genre, list] of byGenre.entries()) {
    if (new Set(list.map((g) => `${g.platform}:${g.storeId}`)).size >= MIN_GENRE_SAMPLE) {
      const slug = `genre-${genre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      results.push(
        computeNicheMetrics(slug, `${genre} (Toàn thể loại)`, genre, 'genre', [genre], list)
      );
    }
  }

  return results.sort((a, b) => b.opportunityScore - a.opportunityScore);
}
