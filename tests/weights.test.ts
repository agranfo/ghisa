import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcWeightFromPercent,
  detectLiftFromName,
  formatKg,
  formatPercentAndKg,
  getLatestMaxes,
  normalizeVariantKey,
  parseNumberInput,
  resolveEffectiveMax,
  roundToStep,
} from '../src/utils/weights.ts';
import type { MaxRecord } from '../src/types.ts';

describe('arrotondamento e calcolo percentuali', () => {
  it('arrotonda correttamente al passo indicato', () => {
    assert.equal(roundToStep(101.2, 2.5), 100);
    assert.equal(roundToStep(101.3, 2.5), 102.5);
    assert.equal(roundToStep(103.8, 2.5), 105);
    assert.equal(roundToStep(102.4, 5), 100);
    assert.equal(roundToStep(102.6, 5), 105);
    assert.equal(roundToStep(63.3, 1), 63);
    assert.equal(roundToStep(63.3, 0.5), 63.5);
    // Passo <= 0 ripiega in sicurezza su 2.5
    assert.equal(roundToStep(101.3, 0), 102.5);
  });

  it('calcola percentuali arrotondate sui massimali', () => {
    assert.equal(calcWeightFromPercent(140, 75, 2.5), 105);
    assert.equal(calcWeightFromPercent(155, 72.5, 2.5), 112.5);
    assert.equal(calcWeightFromPercent(100, 67, 5), 65);
    assert.equal(calcWeightFromPercent(80, 70, 1.25), 56.25);
  });

  it('formatta kg con virgola italiana e stringhe percentuale · kg', () => {
    assert.equal(formatKg(105), '105');
    assert.equal(formatKg(102.5), '102,5');
    assert.equal(formatPercentAndKg(75, 105, '1rm'), '75% · 105 kg');
    assert.equal(formatPercentAndKg(90, undefined, 'topset'), '90% del top set');
    assert.equal(formatPercentAndKg(75, undefined, '1rm'), '75% · — kg');
    assert.equal(formatPercentAndKg(undefined, 80), '80 kg');
    assert.equal(formatPercentAndKg(undefined, undefined), null);
  });

  it('esegue il parsing di input numerici con punto o virgola', () => {
    assert.equal(parseNumberInput('102,5'), 102.5);
    assert.equal(parseNumberInput(' 87.5 '), 87.5);
    assert.equal(parseNumberInput(''), undefined);
    assert.equal(parseNumberInput('0'), undefined);
    assert.equal(parseNumberInput('-50'), undefined);
    assert.equal(parseNumberInput('abc'), undefined);
  });
});

describe('rilevazione alzata e risoluzione massimale effettivo', () => {
  it('riconosce SBD ed evita falsi positivi sui complementari', () => {
    assert.equal(detectLiftFromName('Squat con fermo'), 'squat');
    assert.equal(detectLiftFromName('Panca inclinazione 0°'), 'panca');
    assert.equal(detectLiftFromName('Bench Press'), 'panca');
    assert.equal(detectLiftFromName('Stacco sumo'), 'stacco');
    assert.equal(detectLiftFromName('Deadlift'), 'stacco');
    assert.equal(detectLiftFromName('Good morning bilanciere squat'), 'none');
    assert.equal(detectLiftFromName('Stacco rumeno manubri'), 'none');
    assert.equal(detectLiftFromName('Pressa 45°'), 'none');
  });

  it('normalizza chiavi varianti ignorando accenti e punteggiatura', () => {
    assert.equal(normalizeVariantKey('Panca', 'Variante Élite!'), 'panca variante elite');
  });

  it('seleziona il massimale più recente e rispetta gli override per variante', () => {
    const maxes: MaxRecord[] = [
      { id: 'm1', lift: 'squat', weight: 150, date: '2026-01-10' },
      { id: 'm2', lift: 'squat', weight: 160, date: '2026-03-15' },
      { id: 'm3', lift: 'panca', weight: 100, date: '2026-02-01' },
      { id: 'm4', lift: 'panca', weight: 105, date: '2026-02-01' },
    ];

    const latest = getLatestMaxes(maxes);
    assert.equal(latest.squat?.weight, 160);
    assert.equal(latest.panca?.weight, 105);
    assert.equal(latest.stacco, undefined);

    const def = resolveEffectiveMax('Squat pausa', undefined, 'squat', maxes, {});
    assert.deepEqual(def, { lift: 'squat', maxKg: 160, source: 'squat' });

    const byLiftOverride = resolveEffectiveMax('Variante X', undefined, 'squat', maxes, {
      'variante x': { lift: 'panca' },
    });
    assert.deepEqual(byLiftOverride, { lift: 'panca', maxKg: 105, source: 'panca' });

    const byCustomKg = resolveEffectiveMax('Variante Y', undefined, 'squat', maxes, {
      'variante y': { lift: 'squat', customMaxKg: 120 },
    });
    assert.deepEqual(byCustomKg, { lift: 'squat', maxKg: 120, source: 'custom' });

    const disabled = resolveEffectiveMax('Variante Z', undefined, 'squat', maxes, {
      'variante z': { lift: 'none' },
    });
    assert.deepEqual(disabled, { lift: 'none', maxKg: undefined, source: 'none' });
  });
});
