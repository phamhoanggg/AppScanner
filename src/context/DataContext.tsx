import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type {
  DailyReport,
  EnrichedGame,
  GameHistoryMap,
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
  history: GameHistoryMap;
  reportIndex: ReportIndexItem[];
  selectedReportDate: string;
  setSelectedReportDate: (date: string) => void;
  currentReport: DailyReport | null;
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

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataset, setDataset] = useState<LatestDataset | null>(null);
  const [niches, setNiches] = useState<NicheMetrics[]>([]);
  const [trends, setTrends] = useState<TrendRadarDataset | null>(null);
  const [providersHealth, setProvidersHealth] = useState<ProvidersHealthDataset | null>(null);
  const [history, setHistory] = useState<GameHistoryMap>({});
  const [reportIndex, setReportIndex] = useState<ReportIndexItem[]>([]);
  const [selectedReportDate, setSelectedReportDate] = useState<string>('');
  const [currentReport, setCurrentReport] = useState<DailyReport | null>(null);

  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [selectedGame, setSelectedGame] = useState<EnrichedGame | null>(null);

  const [watchlistGames, setWatchlistGames] = useState<string[]>(() => loadWatchlistGames());
  const [watchlistNiches, setWatchlistNiches] = useState<string[]>(() => loadWatchlistNiches());

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      setLoading(true);
      setError(null);
      try {
        const [latestRes, nichesRes, historyRes, indexRes, trendsRes, providersRes] = await Promise.all([
          fetch('./data/latest.json'),
          fetch('./data/niches.json'),
          fetch('./data/history.json'),
          fetch('./data/reports/index.json'),
          fetch('./data/trends.json'),
          fetch('./data/providers.json'),
        ]);

        if (!latestRes.ok) {
          throw new Error('Chưa có dữ liệu crawl. Hãy chạy `npm run crawl:quick` để tạo dữ liệu lần đầu.');
        }

        const latestJson = (await latestRes.json()) as LatestDataset;
        const nichesJson = nichesRes.ok ? ((await nichesRes.json()) as { niches: NicheMetrics[] }) : { niches: [] };
        const historyJson = historyRes.ok ? ((await historyRes.json()) as GameHistoryMap) : {};
        const indexJson = indexRes.ok ? ((await indexRes.json()) as ReportIndexItem[]) : [];
        const trendsJson = trendsRes.ok ? ((await trendsRes.json()) as TrendRadarDataset) : null;
        const providersJson = providersRes.ok
          ? ((await providersRes.json()) as ProvidersHealthDataset)
          : null;

        if (cancelled) return;
        setDataset(latestJson);
        setNiches(nichesJson.niches || []);
        setTrends(trendsJson);
        setProvidersHealth(providersJson);
        setHistory(historyJson);
        setReportIndex(indexJson);

        const defaultDate = indexJson[0]?.date || latestJson.date;
        setSelectedReportDate(defaultDate);
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedReportDate) return;
    let cancelled = false;
    fetch(`./data/reports/${selectedReportDate}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyReport | null) => {
        if (!cancelled) setCurrentReport(data);
      })
      .catch(() => {
        if (!cancelled) setCurrentReport(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedReportDate]);

  const games = dataset?.games ?? [];

  const gameById = useMemo(() => {
    const map = new Map<string, EnrichedGame>();
    for (const g of games) map.set(g.id, g);
    return map;
  }, [games]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>(dataset?.countries ?? []);
    for (const g of games) set.add(g.country);
    return Array.from(set).sort();
  }, [dataset, games]);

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
        history,
        reportIndex,
        selectedReportDate,
        setSelectedReportDate,
        currentReport,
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
