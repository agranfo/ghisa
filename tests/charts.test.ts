import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildExerciseChartPoints, buildMaxChartPoints } from '../src/utils/charts.ts';
import type { MaxRecord } from '../src/types.ts';

describe('serie dati reali per grafici performance', () => {
  it('ordina cronologicamente i massimali dell’alzata scelta senza stime', () => {
    const maxes: MaxRecord[] = [
      { id: 'm3', lift: 'squat', weight: 150, date: '2026-03-15', note: 'Test palestra' },
      { id: 'm1', lift: 'squat', weight: 135, date: '2026-01-10' },
      { id: 'm2', lift: 'panca', weight: 100, date: '2026-02-01' },
      { id: 'm4', lift: 'squat', weight: 0, date: '2026-02-10' },
    ];

    const pts = buildMaxChartPoints(maxes, 'squat');
    assert.deepEqual(pts, [
      { date: '2026-01-10', value: 135, label: undefined },
      { date: '2026-03-15', value: 150, label: 'Test palestra' },
    ]);
  });

  it('usa il carico massimo effettivamente registrato per seduta e scarta sedute vuote', () => {
    const pts = buildExerciseChartPoints([
      { date: '2026-03-10', week: 2, day: 1, setWeights: [80, 85, 82.5] },
      { date: '2026-03-03', week: 1, day: 1, setWeights: [75, 80] },
      { date: '2026-03-12', week: 2, day: 2, setWeights: [] },
    ]);

    assert.deepEqual(pts, [
      { date: '2026-03-03', value: 80, label: 'G1 · Sett. 1' },
      { date: '2026-03-10', value: 85, label: 'G1 · Sett. 2' },
    ]);
  });
});
