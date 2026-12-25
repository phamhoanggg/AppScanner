import { HashRouter, Route, Routes } from 'react-router-dom';
import { DataProvider } from './context/DataContext';
import { Layout } from './components/Layout';
import { DailyReportPage } from './pages/DailyReportPage';
import { NewReleasesPage } from './pages/NewReleasesPage';
import { TrendingPage } from './pages/TrendingPage';
import { NicheFinderPage } from './pages/NicheFinderPage';
import { TrendRadarPage } from './pages/TrendRadarPage';
import { VisualSearchPage } from './pages/VisualSearchPage';
import { ExplorerPage } from './pages/ExplorerPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <HashRouter>
      <DataProvider>
        <Layout>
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
        </Layout>
      </DataProvider>
    </HashRouter>
  );
}
