import { Suspense, lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { AppDataProvider } from './context/AppDataContext';
import { OggiPage } from './pages/OggiPage';

const CalendarioPage = lazy(() =>
  import('./pages/CalendarioPage').then((m) => ({ default: m.CalendarioPage }))
);
const SchedaPage = lazy(() =>
  import('./pages/SchedaPage').then((m) => ({ default: m.SchedaPage }))
);
const MassimaliPage = lazy(() =>
  import('./pages/MassimaliPage').then((m) => ({ default: m.MassimaliPage }))
);

function RouteFallback() {
  return (
    <div className="py-12 text-center text-sm text-[var(--fg-muted)]">
      Caricamento...
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppDataProvider>
        <HashRouter>
          <Layout>
            <ErrorBoundary>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<OggiPage />} />
                  <Route path="/calendario" element={<CalendarioPage />} />
                  <Route path="/scheda" element={<SchedaPage />} />
                  <Route path="/massimali" element={<MassimaliPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </Layout>
        </HashRouter>
      </AppDataProvider>
    </ErrorBoundary>
  );
}
