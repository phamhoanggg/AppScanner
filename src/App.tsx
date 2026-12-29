import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { DataProvider } from './context/DataContext';
import { Layout } from './components/Layout';
import { DailyReportPage } from './pages/DailyReportPage';

// The home page ships in the main bundle; the rest (and the chart library) load when opened.
const NewReleasesPage = lazy(() => import('./pages/NewReleasesPage').then((m) => ({ default: m.NewReleasesPage })));
const TrendingPage = lazy(() => import('./pages/TrendingPage').then((m) => ({ default: m.TrendingPage })));
const NicheFinderPage = lazy(() => import('./pages/NicheFinderPage').then((m) => ({ default: m.NicheFinderPage })));
const TrendRadarPage = lazy(() => import('./pages/TrendRadarPage').then((m) => ({ default: m.TrendRadarPage })));
const VisualSearchPage = lazy(() => import('./pages/VisualSearchPage').then((m) => ({ default: m.VisualSearchPage })));
const ExplorerPage = lazy(() => import('./pages/ExplorerPage').then((m) => ({ default: m.ExplorerPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

export default function App() {
  return (
    <HashRouter>
      <DataProvider>
        <Layout>
          <Suspense fallback={<div className="py-20 text-center text-slate-400">Đang tải...</div>}>
            <Routes>
              <Route path="/" element={<DailyReportPage />} />
              <Route path="/new-releases" element={<NewReleasesPage />} />
              <Route path="/trending" element={<TrendingPage />} />
              <Route path="/niches" element={<NicheFinderPage />} />
              <Route path="/trends" element={<TrendRadarPage />} />
              <Route path="/visual-search" element={<VisualSearchPage />} />
              <Route path="/explorer" element={<ExplorerPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </Suspense>
        </Layout>
      </DataProvider>
    </HashRouter>
  );
}
