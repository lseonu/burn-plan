import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import './index.css';
import { loadData, type LoadState } from './data';
import { workerClient } from './workerClient';
import { AppProvider } from './state';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer, Header } from './components/Layout';
import { Skeleton } from './components/ui';
import { NoDataset } from './pages/NoDataset';
import { SetupPage } from './pages/Setup';
import { PlanPage } from './pages/Plan';
import { LedgerPage } from './pages/Ledger';
import { ReplayPage } from './pages/Replay';
import { ScoutingPage } from './pages/Scouting';
import { ModelCardPage } from './pages/ModelCard';

function App() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  useEffect(() => {
    loadData().then((s) => {
      if (s.status === 'ready') workerClient.init(s.raw);
      setState(s);
    });
  }, []);
  if (state.status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col">
        <Header nav={false} />
        <main className="mx-auto w-full max-w-[1640px] space-y-4 px-6 py-8" aria-busy="true">
          <Skeleton className="h-8 w-72" /><Skeleton className="h-40 w-full" /><Skeleton className="h-64 w-full" />
        </main>
      </div>
    );
  }
  if (state.status === 'missing') return <NoDataset reason={state.reason} errors={state.errors} />;
  return (
    <AppProvider data={{ dataset: state.dataset, backtest: state.backtest, grid: state.grid, ddragonVersion: state.ddragonVersion }}>
      <HashRouter>
        <div className="flex min-h-screen flex-col">
          <Header />
          <div className="flex-1">
            <ErrorBoundary>
              <Routes>
                <Route path="/" element={<SetupPage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/ledger" element={<LedgerPage />} />
                <Route path="/replay" element={<ReplayPage />} />
                <Route path="/scouting" element={<ScoutingPage />} />
                <Route path="/model" element={<ModelCardPage />} />
                <Route path="*" element={<SetupPage />} />
              </Routes>
            </ErrorBoundary>
          </div>
          <Footer attribution={state.dataset.meta.attribution} gridNote={state.grid?.meta.license} />
        </div>
      </HashRouter>
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);
