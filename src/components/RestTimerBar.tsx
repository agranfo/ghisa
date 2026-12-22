import { useEffect, useState } from 'react';
import { Minus, Plus, RotateCcw, Timer, X } from 'lucide-react';
import {
  type ActiveRestTimerState,
  computeRemainingSeconds,
  formatRestTime,
  savePersistedTimer,
} from '../utils/restTimer';

interface RestTimerBarProps {
  timer: ActiveRestTimerState;
  onUpdate: (next: ActiveRestTimerState | null) => void;
}

export function RestTimerBar({ timer, onUpdate }: RestTimerBarProps) {
  const [remaining, setRemaining] = useState(() => computeRemainingSeconds(timer.endAtMs));

  useEffect(() => {
    const tick = () => {
      setRemaining(computeRemainingSeconds(timer.endAtMs));
    };
    tick();
    const interval = window.setInterval(tick, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', tick);
    };
  }, [timer.endAtMs]);

  const isDone = remaining === 0;

  const adjustDuration = (deltaSec: number) => {
    const nextDuration = Math.max(15, Math.min(1800, timer.durationSec + deltaSec));
    const now = Date.now();
    const nextEndAtMs =
      timer.endAtMs > now ? Math.max(now, timer.endAtMs + deltaSec * 1000) : now + nextDuration * 1000;
    const next: ActiveRestTimerState = {
      ...timer,
      durationSec: nextDuration,
      endAtMs: nextEndAtMs,
    };
    savePersistedTimer(next);
    onUpdate(next);
    setRemaining(computeRemainingSeconds(next.endAtMs, now));
  };

  const restart = () => {
    const next: ActiveRestTimerState = {
      ...timer,
      endAtMs: Date.now() + timer.durationSec * 1000,
    };
    savePersistedTimer(next);
    onUpdate(next);
    setRemaining(timer.durationSec);
  };

  const stop = () => {
    savePersistedTimer(null);
    onUpdate(null);
  };

  return (
    <div
      className={`fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+0.5rem)] left-3 right-3 z-40 mx-auto flex max-w-4xl items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 sm:bottom-4 sm:left-6 sm:right-6 ${
        isDone
          ? 'border-[var(--done)] bg-[var(--done)] text-[var(--done-fg)]'
          : 'border-[var(--accent)] bg-[var(--surface)] text-[var(--fg)]'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Timer
          className={`h-4 w-4 shrink-0 ${isDone ? 'text-[var(--done-fg)]' : 'text-[var(--accent)]'}`}
        />
        <div className="min-w-0">
          <div className="font-display text-2xl font-bold leading-none tabular-nums">
            {isDone ? 'Fine' : formatRestTime(remaining)}
          </div>
          <div
            className={`mt-0.5 truncate text-[11px] ${
              isDone ? 'text-[var(--done-fg)] opacity-90' : 'text-[var(--fg-muted)]'
            }`}
          >
            {timer.label} · {formatRestTime(timer.durationSec)}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => adjustDuration(-15)}
          className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border text-xs font-semibold ${
            isDone
              ? 'border-white/30 bg-white/10 text-[var(--done-fg)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]'
          }`}
          aria-label="Riduci recupero di 15 secondi"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => adjustDuration(15)}
          className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border text-xs font-semibold ${
            isDone
              ? 'border-white/30 bg-white/10 text-[var(--done-fg)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]'
          }`}
          aria-label="Aumenta recupero di 15 secondi"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={restart}
          className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border ${
            isDone
              ? 'border-white/30 bg-white/10 text-[var(--done-fg)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]'
          }`}
          aria-label="Riavvia timer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={stop}
          className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border ${
            isDone
              ? 'border-white/30 bg-white/10 text-[var(--done-fg)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
          }`}
          aria-label="Chiudi timer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
