import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  CalendarDays,
  Download,
  Dumbbell,
  FileSpreadsheet,
  Settings,
  SlidersHorizontal,
  WifiOff,
  X,
} from 'lucide-react';
import { SettingsSheet } from './SettingsSheet';

const NAV_ITEMS = [
  { to: '/', label: 'Oggi', icon: Dumbbell },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays },
  { to: '/scheda', label: 'Scheda', icon: FileSpreadsheet },
  { to: '/massimali', label: 'Massimali', icon: SlidersHorizontal },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [showZipBar, setShowZipBar] = useState(true);
  const [zipStatus, setZipStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const location = useLocation();

  const handleDownloadZip = async () => {
    setZipStatus('loading');
    try {
      const res = await fetch('./ghisa-audit.zip');
      if (!res.ok) throw new Error('File non trovato');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ghisa-audit.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setZipStatus('done');
    } catch {
      setZipStatus('error');
    }
  };

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const currentTitle =
    NAV_ITEMS.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)))
      ?.label ?? 'Ghisa';

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--fg)]">
      {/* Header compatto e solido (senza blur/effetto vetro) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)] pt-safe">
        <div className="mx-auto flex h-13 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-baseline gap-3">
            <span className="font-display text-2xl font-bold tracking-tight text-[var(--fg)] whitespace-nowrap shrink-0">
              Ghisa
            </span>
            <span className="text-sm font-medium text-[var(--fg-muted)] truncate">
              {currentTitle}
            </span>
          </div>

          <nav className="hidden items-center gap-6 sm:flex" aria-label="Navigazione principale desktop">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[var(--accent)] underline decoration-2 underline-offset-8'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] shrink-0"
            aria-label="Impostazioni e backup"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>

        {!isOnline && (
          <div className="border-t border-[var(--border)] bg-[var(--surface-muted)] px-4 py-1.5 text-center text-xs font-medium text-[var(--fg-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5" />
              Modalità offline · Dati salvati sul dispositivo
            </span>
          </div>
        )}
      </header>

      {/* Contenuto principale */}
      <main className="mx-auto max-w-4xl px-4 pb-24 pt-4 sm:px-6 sm:pb-12 sm:pt-6">
        {showZipBar && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadZip()}
              disabled={zipStatus === 'loading'}
              className="flex min-h-[40px] flex-1 items-center gap-2 text-left text-sm font-semibold text-[var(--fg)]"
            >
              <Download className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span>
                {zipStatus === 'loading'
                  ? 'Preparazione ghisa-audit.zip...'
                  : zipStatus === 'done'
                    ? 'Download avviato: ghisa-audit.zip (clicca per ripetere)'
                    : zipStatus === 'error'
                      ? 'Errore download — riprova'
                      : 'Scarica ghisa-audit.zip (38 file · 102 KB)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowZipBar(false)}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--fg-muted)] hover:text-[var(--fg)]"
              aria-label="Chiudi barra download"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {children}
      </main>

      {/* Barra di navigazione in basso (smartphone) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe sm:hidden"
        aria-label="Navigazione principale"
      >
        <div className="grid h-16 grid-cols-4 items-center">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex h-full min-h-[48px] flex-col items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  isActive ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.8} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
