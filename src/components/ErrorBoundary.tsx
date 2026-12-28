import React from 'react';
import { RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] p-6 text-[var(--fg)]">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Qualcosa è andato storto
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
              Si è verificato un errore durante il caricamento della pagina. I tuoi dati salvati sul dispositivo restano al sicuro.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]"
            >
              <RotateCcw className="h-4 w-4" />
              Ricarica app
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
