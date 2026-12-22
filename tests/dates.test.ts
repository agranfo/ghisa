import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthGrid,
  formatDateIT,
  formatDateLongIT,
  getMondayOfWeek,
  getMonthNameIT,
  isSameMonth,
  isSameWeek,
  parseISODate,
  toISODate,
} from '../src/utils/dates.ts';

describe('utility date e griglia calendario', () => {
  it('converte correttamente Date <-> ISO YYYY-MM-DD', () => {
    const d = new Date(2026, 0, 5);
    assert.equal(toISODate(d), '2026-01-05');
    const parsed = parseISODate('2026-01-05');
    assert.equal(parsed.getFullYear(), 2026);
    assert.equal(parsed.getMonth(), 0);
    assert.equal(parsed.getDate(), 5);
  });

  it('formatta date in italiano', () => {
    assert.equal(getMonthNameIT(0), 'Gennaio');
    assert.equal(getMonthNameIT(11), 'Dicembre');
    assert.equal(formatDateIT('2026-03-14'), '14 mar 2026');
    assert.equal(formatDateLongIT('2026-03-14'), 'Sab 14 marzo 2026');
  });

  it('calcola correttamente la settimana ISO Lun-Dom anche tra mesi e anni diversi', () => {
    const sunday = new Date(2026, 0, 4); // Domenica 4 gennaio 2026
    const monday = getMondayOfWeek(sunday);
    assert.equal(toISODate(monday), '2025-12-29');

    assert.equal(isSameWeek('2025-12-29', sunday), true);
    assert.equal(isSameWeek('2026-01-04', sunday), true);
    assert.equal(isSameWeek('2025-12-28', sunday), false);
    assert.equal(isSameWeek('2026-01-05', sunday), false);
  });

  it('verifica appartenenza al mese', () => {
    assert.equal(isSameMonth('2026-02-28', 2026, 1), true);
    assert.equal(isSameMonth('2026-03-01', 2026, 1), false);
  });

  it('costruisce griglie mensili multipli di 7 inclusi anni bisestili', () => {
    const febLeap = buildMonthGrid(2024, 1); // Febbraio 2024 (29 giorni)
    assert.equal(febLeap.length % 7, 0);
    assert.equal(febLeap.filter((c) => c.inMonth).length, 29);
    assert.equal(febLeap.find((c) => c.inMonth)?.iso, '2024-02-01');
    assert.equal(febLeap.filter((c) => c.inMonth).at(-1)?.iso, '2024-02-29');

    const febNormal = buildMonthGrid(2025, 1); // Febbraio 2025 (28 giorni)
    assert.equal(febNormal.length % 7, 0);
    assert.equal(febNormal.filter((c) => c.inMonth).length, 28);

    // Dicembre 2026 -> controlla rollover al gennaio 2027
    const dec2026 = buildMonthGrid(2026, 11);
    assert.equal(dec2026.length % 7, 0);
    assert.equal(dec2026[0].iso, '2026-11-30');
    assert.equal(dec2026.at(-1)?.iso, '2027-01-03');
  });
});
