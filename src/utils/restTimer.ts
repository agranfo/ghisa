export interface ActiveRestTimerState {
  endAtMs: number;
  durationSec: number;
  label: string;
}

const STORAGE_KEY = 'ghisa-rest-timer-v1';

export function computeRemainingSeconds(endAtMs: number, nowMs: number = Date.now()): number {
  return Math.max(0, Math.ceil((endAtMs - nowMs) / 1000));
}

export function formatRestTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function loadPersistedTimer(): ActiveRestTimerState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveRestTimerState>;
    if (
      typeof parsed.endAtMs !== 'number' ||
      !Number.isFinite(parsed.endAtMs) ||
      typeof parsed.durationSec !== 'number' ||
      !Number.isFinite(parsed.durationSec) ||
      parsed.durationSec <= 0
    ) {
      return null;
    }
    return {
      endAtMs: parsed.endAtMs,
      durationSec: parsed.durationSec,
      label: typeof parsed.label === 'string' ? parsed.label : 'Recupero',
    };
  } catch {
    return null;
  }
}

export function savePersistedTimer(state: ActiveRestTimerState | null): void {
  try {
    if (!state) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignora errori storage (es. modalità privata)
  }
}
