import type { CoreLift, MaxRecord } from '../types';

export interface PerformanceChartPoint {
  date: string;
  value: number;
  label?: string;
}

export interface ExerciseHistoryPointSource {
  date: string;
  week: number;
  day: number;
  setWeights: number[];
}

/**
 * Restituisce i punti cronologici reali dei massimali 1RM registrati per una data alzata.
 * Nessuna stima: usa esclusivamente i valori salvati dall'utente.
 */
export function buildMaxChartPoints(
  maxes: MaxRecord[],
  lift: CoreLift
): PerformanceChartPoint[] {
  return maxes
    .filter((m) => m.lift === lift && Number.isFinite(m.weight) && m.weight > 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m) => ({
      date: m.date,
      value: m.weight,
      label: m.note?.trim() || undefined,
    }));
}

/**
 * Restituisce i punti cronologici reali per un esercizio usando il carico massimo
 * effettivamente registrato in ogni seduta completata.
 */
export function buildExerciseChartPoints(
  entries: ExerciseHistoryPointSource[]
): PerformanceChartPoint[] {
  const withWeights = entries
    .map((entry) => {
      const valid = entry.setWeights.filter((w) => Number.isFinite(w) && w > 0);
      if (valid.length === 0) return null;
      return {
        date: entry.date,
        value: Math.max(...valid),
        label: `G${entry.day} · Sett. ${entry.week}`,
      };
    })
    .filter((p): p is { date: string; value: number; label: string } => p !== null);

  return withWeights.sort((a, b) => a.date.localeCompare(b.date));
}
