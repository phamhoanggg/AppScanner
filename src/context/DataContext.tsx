import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type {
  DailyReport,
  EnrichedGame,
  GameHistoryMap,
  GameHistoryPoint,
  LatestDataset,
  NicheMetrics,
  Platform,
  ProvidersHealthDataset,
  ReportIndexItem,
  TrendRadarDataset,
} from '../../scripts/types';
import {
  loadWatchlistGames,
  loadWatchlistNiches,
  saveWatchlistGames,
  saveWatchlistNiches,
} from '../lib/storage';

interface DataContextValue {
  loading: boolean;
  error: string | null;
  dataset: LatestDataset | null;
  games: EnrichedGame[];
  filteredGames: EnrichedGame[];
  gameById: Map<string, EnrichedGame>;
  niches: NicheMetrics[];
  trends: TrendRadarDataset | null;
  providersHealth: ProvidersHealthDataset | null;
  reportIndex: ReportIndexItem[];
  selectedReportDate: string;
  setSelectedReportDate: (date: string) => void;
  currentReport: DailyReport | null;
  reportLoading: boolean;
  platformFilter: 'all' | Platform;
  setPlatformFilter: (p: 'all' | Platform) => void;
  countryFilter: string;
  setCountryFilter: (c: string) => void;
  availableCountries: string[];
  selectedGame: EnrichedGame | null;
  setSelectedGame: (g: EnrichedGame | null) => void;
  watchlistGames: string[];
  toggleWatchlistGame: (id: string) => void;
  watchlistNiches: string[];
  toggleWatchlistNiche: (id: string) => void;
}

const DataContext = createContext<DataContextValue | null>(null);

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return (await res.json()) as T;
}

const historyShards = new Map<string, Promise<GameHistoryMap>>();

/** Loads the small per-store, per-country history file on first use. */
export function loadGameHistory(gameId: string): Promise<GameHistoryPoint[]> {
  const shard = gameId.split(':').slice(0, 2).join('-');
  let request = historyShards.get(shard);
  if (!request) {
    request = fetchJson<GameHistoryMap>(`./data/history/${shard}.json`);
    request.catch(() => historyShards.delete(shard)); // allow a retry after a network error
    historyShards.set(shard, request);
  }
  return request.then((map) => map[gameId] ?? []);
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataset, setDataset] = useState<LatestDataset | null>(null);
  const [niches, setNiches] = useState<NicheMetrics[]>([]);
  const [trends, setTrends] = useState<TrendRadarDataset | null>(null);
  const [providersHealth, setProvidersHealth] = useState<ProvidersHealthDataset | null>(null);
  const [reportIndex, setReportIndex] = useState<ReportIndexItem[]>([]);
  const [selectedReportDate, setSelectedReportDate] = useState<string>('');
  const [currentReport, setCurrentReport] = useState<DailyReport | null>(null);
  const [reportLoading, setReportLoading] = useState(true);

  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [selectedGame, setSelectedGame] = useState<EnrichedGame | null>(null);

  const [watchlistGames, setWatchlistGames] = useState<string[]>(() => loadWatchlistGames());
  const [watchlistNiches, setWatchlistNiches] = useState<string[]>(() => loadWatchlistNiches());

  // The report files are small and self-contained, so the home page does not wait for the full dataset.
  useEffect(() => {
    let cancelled = false;
    fetchJson<ReportIndexItem[]>('./data/reports/index.json')
      .then((index) => {
        if (cancelled) return;
        setReportIndex(index);
        if (index.length > 0) setSelectedReportDate(index[0].date);
        else setReportLoading(false);
      })
      .catch(() => {
        if (!cancelled) setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedReportDate) return;
    let cancelled = false;
    setReportLoading(true);
    fetchJson<DailyReport>(`./data/reports/${selectedReportDate}.json`)
      .catch(() => null)
      .then((data) => {
        if (cancelled) return;
        setCurrentReport(data);
        setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedReportDate]);

  useEffect(() => {
    let cancelled = false;
    async function loadDataset() {
      const [latest, nichesFile, trendsFile, providersFile] = await Promise.all([
        fetchJson<LatestDataset>('./data/latest.json').catch(() => null),
        fetchJson<{ niches: NicheMetrics[] }>('./data/niches.json').catch(() => null),
        fetchJson<TrendRadarDataset>('./data/trends.json').catch(() => null),
        fetchJson<ProvidersHealthDataset>('./data/providers.json').catch(() => null),
      ]);
      if (cancelled) return;
      if (latest) setDataset(latest);
      else setError('Không tải được dữ liệu game. Hãy kiểm tra kết nối mạng rồi tải lại trang.');
      setNiches(nichesFile?.niches ?? []);
      setTrends(trendsFile);
      setProvidersHealth(providersFile);
      setLoading(false);
    }
    loadDataset();
    return () => {
      cancelled = true;
    };
  }, []);

  const games = dataset?.games ?? [];

  const gameById = useMemo(() => {
    const map = new Map<string, EnrichedGame>();
    for (const g of games) map.set(g.id, g);
    return map;
  }, [games]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>(dataset?.countries ?? currentReport?.countries ?? []);
    for (const g of games) set.add(g.country);
    return Array.from(set).sort();
  }, [dataset, games, currentReport]);

  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      if (platformFilter !== 'all' && g.platform !== platformFilter) return false;
      if (countryFilter !== 'all' && g.country !== countryFilter) return false;
      return true;
    });
  }, [games, platformFilter, countryFilter]);

  const toggleWatchlistGame = (id: string) => {
    setWatchlistGames((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      saveWatchlistGames(next);
      return next;
    });
  };

  const toggleWatchlistNiche = (id: string) => {
    setWatchlistNiches((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      saveWatchlistNiches(next);
      return next;
    });
  };

  return (
    <DataContext.Provider
      value={{
        loading,
        error,
        dataset,
        games,
        filteredGames,
        gameById,
        niches,
        trends,
        providersHealth,
        reportIndex,
        selectedReportDate,
        setSelectedReportDate,
        currentReport,
        reportLoading,
        platformFilter,
        setPlatformFilter,
        countryFilter,
        setCountryFilter,
        availableCountries,
        selectedGame,
        setSelectedGame,
        watchlistGames,
        toggleWatchlistGame,
        watchlistNiches,
        toggleWatchlistNiche,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
