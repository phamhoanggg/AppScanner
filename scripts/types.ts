export type Platform = 'android' | 'ios';
export type CountryCode = 'us' | 'vn' | string;
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type NicheQuadrant = 'blue_ocean' | 'rising_trend' | 'red_ocean' | 'low_potential';
export type GameLabel =
  | 'new_release'
  | 'rising'
  | 'trending'
  | 'breakout_candidate'
  | 'stable_hit'
  | 'early_watch';
export type ProviderStatus = 'success' | 'partial' | 'failed' | 'disabled';

export interface ProviderHealthRecord {
  id: string;
  name: string;
  category: 'store_chart' | 'metadata' | 'social_search' | 'commercial_api';
  enabled: boolean;
  status: ProviderStatus;
  recordsCollected: number;
  requestsMade: number;
  latencyMs: number;
  lastSyncedAt: string;
  note?: string;
  error?: string;
}

export interface ProvidersHealthDataset {
  date: string;
  generatedAt: string;
  providers: ProviderHealthRecord[];
}

export interface MicroNicheConfig {
  id: string;
  name: string;
  category: string;
  keywords: string[];
}

export interface CrawlerConfig {
  countries: CountryCode[];
  chartLimit: number;
  quickChartLimit: number;
  nicheSearchLimit: number;
  quickNicheSearchLimit: number;
  historyRetentionDays: number;
  detailFetchConcurrency: number;
  delayBetweenRequestsMs: number;
  bigPublishers: string[];
  microNiches: MicroNicheConfig[];
}

export interface RawGameData {
  id: string; // e.g. "android:com.foo.bar" or "ios:123456789"
  storeId: string;
  platform: Platform;
  country: CountryCode;
  title: string;
  developer: string;
  icon: string;
  url: string;
  genre: string;
  genreId?: string;
  summary?: string;
  description?: string;
  score: number; // 0-5
  ratings: number;
  reviews: number;
  price: number;
  free: boolean;
  offersIAP: boolean;
  iapRange?: string; // e.g. "$0.99 - $99.99 per item"
  adSupported: boolean;
  minInstalls?: number;
  maxInstalls?: number;
  released?: string; // ISO date string YYYY-MM-DD
  updated?: string; // ISO date string YYYY-MM-DD
  screenshots: string[];
  chartRanks: {
    topFree?: number;
    topGrossing?: number;
    topPaid?: number;
    topNewFree?: number;
  };
  sources?: string[];
  appBrainDeltaFree?: number;
  matchedNiches: string[]; // niche IDs
  sampleComplaints?: string[]; // 1-3 star review snippets
  ratingsCarried?: boolean; // rating data missing today, last known value reused
}

export interface GameMetrics {
  daysSinceRelease: number | null;
  isNewRelease: boolean; // <= 45 days
  isBigPublisher: boolean;
  rankDeltaFree: number | null; // positive = climbed up
  rankDeltaGrossing: number | null;
  ratingsDelta: number | null; // per day
  ratingVelocity: number; // ratings per day (delta or age-normalized)
  estDailyDownloads: number;
  installsDaily?: number | null; // real worldwide installs per day (Google Play only)
  installsWindowDays?: number | null; // days installsDaily is averaged over
  estDailyRevenue: number; // USD
  estMonthlyDownloads: number;
  estMonthlyRevenue: number;
  momentumScore: number; // 0-100 (overall blend)
  risingScore: number; // 0-100 (rate of change / velocity)
  popularityScore: number; // 0-100 (current scale)
  labels: GameLabel[];
  whyDetected: string[];
  confidence: ConfidenceLevel;
  estimationBasis: string;
}

export interface EnrichedGame extends RawGameData {
  metrics: GameMetrics;
  firstSeenDate: string;
  lastSeenDate: string;
}

export interface GameHistoryPoint {
  date: string;
  rankFree?: number | null;
  rankGrossing?: number | null;
  ratings: number;
  score: number;
  maxInstalls?: number; // worldwide Google Play install count
  estDailyDownloads: number;
  estDailyRevenue: number;
}

export type GameHistoryMap = Record<string, GameHistoryPoint[]>;

export interface NicheMetrics {
  id: string;
  name: string;
  category: string;
  type: 'micro_niche' | 'genre';
  keywords: string[];
  gameCount: number;
  newcomerCount: number; // released <= 90 days
  newcomerRate: number; // 0-100 (%)
  indieRatio: number; // 0-100 (%)
  bigPublisherRatio: number; // 0-100 (%)
  avgRating: number;
  avgAgeDays: number;
  totalEstDailyDownloads: number;
  totalEstDailyRevenue: number;
  avgRatingVelocity: number;
  grossingPresenceRate: number; // % of games in top grossing
  demandScore: number; // 0-100
  competitionScore: number; // 0-100 (lower = easier to enter)
  qualityGapScore: number; // 0-100 (higher = incumbents have worse ratings)
  opportunityScore: number; // 0-100
  quadrant: NicheQuadrant;
  topGameIds: string[];
  breakoutNewcomerIds: string[];
  sampleComplaints: string[];
  emergingKeywords: string[];
}

export interface AIReportInsight {
  provider: 'gemini' | 'openai' | 'rule_based';
  generatedAt: string;
  executiveSummary: string;
  trendingHighlights: string[];
  nicheOpportunities: {
    nicheName: string;
    whyNow: string;
    painPoints: string[];
    gameConceptIdea: string;
  }[];
  watchouts: string[];
}

export interface DailyReport {
  date: string;
  generatedAt: string;
  countries: CountryCode[];
  kpis: {
    totalGamesTracked: number; // unique apps
    marketRecords: number; // app x country rows
    newReleases30d: number; // unique apps
    androidGames: number;
    iosGames: number;
    totalEstDailyDownloads: number;
    totalEstDailyRevenue: number;
    blueOceanNicheCount: number;
  };
  topNewBreakouts: string[]; // game IDs
  topMomentumMovers: string[]; // game IDs
  topGrossingLeaders: string[]; // game IDs
  spotlightNicheIds: string[]; // niche IDs
  aiInsight: AIReportInsight;
  /** Same figures for each platform/country filter, keyed by segmentKey(). */
  segments: Record<string, ReportSegment>;
  /** Games and niches as they were on this date, so an old report never shows today's numbers. */
  games: Record<string, EnrichedGame>;
  niches: NicheMetrics[];
}

export interface ReportSegment {
  kpis: Omit<DailyReport['kpis'], 'blueOceanNicheCount'>;
  topNewBreakouts: string[];
  topMomentumMovers: string[];
}

export interface LatestDataset {
  date: string;
  generatedAt: string;
  countries: CountryCode[];
  totalGames: number; // app x country rows
  uniqueGames?: number;
  games: EnrichedGame[];
}

export interface ReportIndexItem {
  date: string;
  totalGamesTracked: number;
  newReleases30d: number;
  blueOceanNicheCount: number;
  provider: AIReportInsight['provider'];
}

export type TrendSourceType =
  | 'wechat_china'
  | 'social_viral'
  | 'indie_radar'
  | 'steam_indie'
  | 'industry_deep_dive'
  | 'google_trends'
  | 'youtube_api'
  | 'reddit_api'
  | 'twitch_api';

export interface TrendSignalItem {
  id: string;
  title: string;
  link: string;
  sourceName: string;
  sourceType: TrendSourceType;
  publishedAt: string;
  tags: string[];
  matchedNicheIds: string[];
  engagement?: {
    views?: number;
    upvotes?: number;
    comments?: number;
  };
}

export interface SearchSuggestionItem {
  term: string;
  seed: string;
  channel: 'youtube' | 'google' | 'google_play';
  isNew: boolean;
  matchedNicheId?: string;
}

export interface KeywordSpike {
  keyword: string;
  mentions: number;
  spikeScore: number; // 0-100
  channels: string[];
  isNew: boolean;
  matchedNicheId?: string;
}

export interface TrendRadarDataset {
  date: string;
  generatedAt: string;
  summary: {
    totalSignals: number;
    wechatChinaCount: number;
    socialViralCount: number;
    searchSuggestionsCount: number;
    newSpikesCount: number;
  };
  keywordSpikes: KeywordSpike[];
  searchSuggestions: SearchSuggestionItem[];
  wechatChinaSignals: TrendSignalItem[];
  socialViralSignals: TrendSignalItem[];
}
