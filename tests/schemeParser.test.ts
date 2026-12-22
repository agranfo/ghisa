import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanLines,
  expandSetPrescription,
  formatCanonicalScheme,
  formatDayLabel,
  formatStoredSchemeForDisplay,
  parseSchemeText,
  resolveExercisePresentation,
} from '../src/parsers/schemeParser.ts';
import type { ExercisePlan } from '../src/types.ts';

describe('cleanLines e formatDayLabel', () => {
  it('normalizza spazi e righe vuote', () => {
    assert.deepEqual(cleanLines('  RIGA UNO \r\n\n  RIGA   DUE  '), ['RIGA UNO', 'RIGA DUE']);
  });

  it('formatta etichette giornata in maiuscolo', () => {
    assert.equal(formatDayLabel('GIORNO UNO', 1), 'Giorno Uno');
    assert.equal(formatDayLabel('GIORNO QUATTRO', 4), 'Giorno Quattro');
    assert.equal(formatDayLabel('  ', 2), 'Giorno 2');
    assert.equal(formatDayLabel('Giorno A', 1), 'Giorno A');
  });
});

describe('parseSchemeText', () => {
  it('interpreta correttamente la notazione con suffisso "s" (RIP × SERIEs)', () => {
    const res = parseSchemeText('65% 4X3s', { isWeeklySubtable: true });
    assert.equal(res.sets.length, 1);
    assert.equal(res.sets[0].sets, 3);
    assert.equal(res.sets[0].reps, '4');
    assert.equal(res.sets[0].percent, 65);
    assert.equal(res.sets[0].percentRef, '1rm');
    assert.equal(res.displayScheme, '3×4 · 65%');
    assert.deepEqual(res.warnings, []);
  });

  it('interpreta correttamente la notazione senza suffisso "s" (SERIE × RIP)', () => {
    const res = parseSchemeText('3X8');
    assert.equal(res.sets.length, 1);
    assert.equal(res.sets[0].sets, 3);
    assert.equal(res.sets[0].reps, '8');
    assert.equal(res.displayScheme, '3×8');
  });

  it('gestisce il formato completo SERIE×RIP×% (es. 4X4X65%)', () => {
    const res = parseSchemeText('4X4X65%', { isWeeklySubtable: true });
    assert.equal(res.sets.length, 1);
    assert.equal(res.sets[0].sets, 4);
    assert.equal(res.sets[0].reps, '4');
    assert.equal(res.sets[0].percent, 65);
    assert.equal(res.sets[0].percentRef, '1rm');
    assert.equal(res.displayScheme, '4×4 · 65%');
  });

  it('gestisce top set RPE + backoff collegato al top set', () => {
    const res = parseSchemeText('5@8 + 5X2s 88%', { isWeeklySubtable: true });
    assert.equal(res.sets.length, 2);
    assert.equal(res.sets[0].sets, 1);
    assert.equal(res.sets[0].reps, '5');
    assert.equal(res.sets[0].rpe, '8');
    assert.equal(res.sets[1].sets, 2);
    assert.equal(res.sets[1].reps, '5');
    assert.equal(res.sets[1].percent, 88);
    assert.equal(res.sets[1].percentRef, 'topset');
    assert.equal(res.displayScheme, '1×5@8 + 2×5 · 88%');
  });

  it('non trasforma il riferimento RPE di una istruzione multi-riga in una serie', () => {
    const res = parseSchemeText('USA IL PESO DEL\n5@7\n95% 5X2s', { isWeeklySubtable: true });
    assert.equal(res.instruction, 'USA IL PESO DEL 5@7');
    assert.equal(res.sets.length, 1);
    assert.equal(res.sets[0].sets, 2);
    assert.equal(res.sets[0].reps, '5');
    assert.equal(res.sets[0].percent, 95);
    assert.equal(res.sets[0].percentRef, 'topset');
    assert.equal(res.displayScheme, '2×5 · 95%');
  });

  it('separa sostituzione nome esercizio e modificatore breve dallo schema', () => {
    const override = parseSchemeText('SQUAT CLASSICO\n5X5X62%', { isWeeklySubtable: true });
    assert.equal(override.overrideExerciseName, 'SQUAT CLASSICO');
    assert.equal(override.displayScheme, '5×5 · 62%');

    const withMod = parseSchemeText('FERMO\n4@8 + 4X2s 92%', { isWeeklySubtable: true });
    assert.equal(withMod.modifier, 'FERMO');
    assert.equal(withMod.displayScheme, '1×4@8 + 2×4 · 92%');
  });

  it('gestisce liste separate da virgola con o senza virgola finale', () => {
    const res = parseSchemeText('68% 2,5,4,\n78% 1X3s', { isWeeklySubtable: true });
    assert.equal(res.sets.length, 2);
    assert.equal(res.displayScheme, '2/5/4 · 68% + 3×1 · 78%');
    const expanded = res.sets.flatMap(expandSetPrescription);
    assert.deepEqual(
      expanded.map((s) => `${s.repsLabel}:${s.percent}`),
      ['2:68', '5:68', '4:68', '1:78', '1:78', '1:78']
    );
  });

  it('divide blocchi multipli tipo "2X8, 2X15" in due prescrizioni distinte', () => {
    const res = parseSchemeText('2X8, 2X15');
    assert.equal(res.displayScheme, '2×8 + 2×15');
    const expanded = res.sets.flatMap(expandSetPrescription);
    assert.deepEqual(
      expanded.map((s) => s.repsLabel),
      ['8', '8', '15', '15']
    );
  });

  it('gestisce il refuso tipo "4X2Xs 90%" e genera un avviso', () => {
    const res = parseSchemeText('4X2Xs 90%', { isWeeklySubtable: true });
    assert.equal(res.sets[0].sets, 2);
    assert.equal(res.sets[0].reps, '4');
    assert.equal(res.sets[0].percent, 90);
    assert.equal(res.displayScheme, '2×4 · 90%');
    assert.equal(res.warnings.length, 1);
  });

  it('preserva testi non riconosciuti senza inventare numeri', () => {
    const res = parseSchemeText('AMRAP 3 minuti');
    assert.equal(res.sets.length, 1);
    assert.equal(res.sets[0].ambiguous, true);
    assert.equal(res.sets[0].reps, 'AMRAP 3 minuti');
    assert.equal(res.warnings.length, 1);
  });
});

describe('resolveExercisePresentation e formatStoredSchemeForDisplay', () => {
  it('promuove il nome variante più specifico e applica la sostituzione settimanale', () => {
    const ex: ExercisePlan = {
      id: 'ex_1',
      day: 1,
      order: 0,
      name: 'PANCA',
      variant: 'PANCA FERMO LUNGO',
      isSchema: true,
      lift: 'panca',
      baseSchemeRaw: 'SCHEMA',
      warnings: [],
      weekSchemes: {
        1: { raw: '70% 4X3s', sets: [], warnings: [] },
        2: { raw: 'PANCA STRETTA\n3X5X65%', sets: [], warnings: [] },
      },
    };

    const w1 = resolveExercisePresentation(ex, 1);
    assert.equal(w1.displayName, 'PANCA FERMO LUNGO');
    assert.equal(w1.displayScheme, '3×4 · 70%');

    const w2 = resolveExercisePresentation(ex, 2);
    assert.equal(w2.displayName, 'PANCA STRETTA');
    assert.equal(w2.displayScheme, '3×5 · 65%');
  });

  it('segnala settimana mancante senza inventare dati', () => {
    const ex: ExercisePlan = {
      id: 'ex_2',
      day: 2,
      order: 0,
      name: 'STACCO',
      isSchema: true,
      lift: 'stacco',
      baseSchemeRaw: 'SCHEMA',
      warnings: [],
      weekSchemes: {},
    };
    const w3 = resolveExercisePresentation(ex, 3);
    assert.equal(w3.displayScheme, '—');
    assert.equal(w3.sets.length, 0);
    assert.equal(w3.warnings.length, 1);
  });

  it('formatta in modo canonico vecchi rawScheme salvati', () => {
    assert.equal(formatStoredSchemeForDisplay('VARIANTE ALTA\n4X5X70%'), '4×5 · 70%');
    assert.equal(formatStoredSchemeForDisplay('5@8 + 5X2s 90%'), '1×5@8 + 2×5 · 90%');
    assert.equal(formatStoredSchemeForDisplay('3×8'), '3×8');
    assert.equal(formatStoredSchemeForDisplay(''), '—');
    assert.equal(formatCanonicalScheme([], 'fallback\nraw'), 'fallback · raw');
  });
});
