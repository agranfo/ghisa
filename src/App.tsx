import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AppDataProvider } from './context/AppDataContext';
import { CalendarioPage } from './pages/CalendarioPage';
import { MassimaliPage } from './pages/MassimaliPage';
import { OggiPage } from './pages/OggiPage';
import { SchedaPage } from './pages/SchedaPage';

export default function App() {
  return (
    <AppDataProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<OggiPage />} />
            <Route path="/calendario" element={<CalendarioPage />} />
            <Route path="/scheda" element={<SchedaPage />} />
            <Route path="/massimali" element={<MassimaliPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </AppDataProvider>
  );
}
