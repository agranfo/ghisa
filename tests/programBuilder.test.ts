import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildImportPreview, relinkExerciseToSubtable } from '../src/parsers/programBuilder.ts';
import type { RawTableData } from '../src/types.ts';

function c(text: string, highlight = false) {
  return { text, highlight };
}

describe('buildImportPreview', () => {
  it('restituisce avviso se il file non contiene tabelle', () => {
    const preview = buildImportPreview([], 'scheda_vuota.docx');
    assert.equal(preview.exercises.length, 0);
    assert.equal(preview.rawTablesCount, 0);
    assert.equal(preview.globalWarnings.length, 1);
  });

  it('collega tabella generale e sottotabelle gestendo intestazioni duplicate in ordine naturale', () => {
    const tables: RawTableData[] = [
      {
        id: 't_gen',
        rows: [
          [c('GIORNO UNO'), c('GIORNO DUE'), c('GIORNO TRE'), c('GIORNO QUATTRO')],
          [c('SQUAT PAUSA\nSCHEMA', true), c('STACCO REGOLARE\nSCHEMA', true), c('AFFONDI\n3X10'), c('PANCA\nSCHEMA', true)],
          [c('PANCA\nSCHEMA', true), c('PANCA COMP\nSCHEMA', true), c('TRAZIONI\n4X6'), c('BICIPITI\n2X12, 2X15')],
        ],
      },
      {
        id: 't_sub1',
        rows: [
          [c('SETTIMANA'), c('SQUAT PAUSA'), c('STACCO REGOLARE')],
          [c('1'), c('60% 5X3s'), c('65% 4X4s')],
          [c('2'), c('65% 5X3s'), c('')],
        ],
      },
      {
        id: 't_sub2',
        rows: [
          [c('SETTIMANA'), c('PANCA MEDIA'), c('PANCA COMP'), c('PANCA MEDIA')],
          [c('1'), c('70% 4X4'), c('72% 3X5s'), c('75% 2X4s')],
          [c('2'), c('72% 4X4'), c('74% 4X5s'), c('78% 3X4s')],
        ],
      },
    ];

    const preview = buildImportPreview(tables, 'programma_esempio.docx');
    assert.equal(preview.totalWeeks, 2);
    assert.deepEqual(preview.dayLabels, {
      1: 'Giorno Uno',
      2: 'Giorno Due',
      3: 'Giorno Tre',
      4: 'Giorno Quattro',
    });
    assert.equal(preview.exercises.length, 8);
    assert.ok(preview.globalWarnings.some((w) => w.includes('PANCA MEDIA')));

    const squat = preview.exercises.find((e) => e.name === 'SQUAT PAUSA')!;
    assert.equal(squat.lift, 'squat');
    assert.equal(squat.weekSchemes?.[1].displayScheme, '3×5 · 60%');
    assert.equal(squat.weekSchemes?.[2].displayScheme, '3×5 · 65%');

    const deadlift = preview.exercises.find((e) => e.name === 'STACCO REGOLARE')!;
    assert.equal(deadlift.lift, 'stacco');
    assert.ok(deadlift.warnings.some((w) => w.includes('Settimana 2 mancante')));

    // Intestazioni duplicate "PANCA MEDIA" assegnate in ordine: G1 -> col 1, G2 -> col 2, G4 -> col 3
    const pancaG1 = preview.exercises.find((e) => e.day === 1 && e.name === 'PANCA')!;
    const pancaG2 = preview.exercises.find((e) => e.day === 2 && e.name === 'PANCA COMP')!;
    const pancaG4 = preview.exercises.find((e) => e.day === 4 && e.name === 'PANCA')!;
    assert.equal(pancaG1.variant, 'PANCA MEDIA');
    assert.equal(pancaG1.weekSchemes?.[1].displayScheme, '4×4 · 70%');
    assert.equal(pancaG2.variant, 'PANCA COMP');
    assert.equal(pancaG2.weekSchemes?.[1].displayScheme, '5×3 · 72%');
    assert.equal(pancaG4.variant, 'PANCA MEDIA');
    assert.equal(pancaG4.weekSchemes?.[1].displayScheme, '4×2 · 75%');
  });

  it('segnala esercizio SCHEMA senza sottotabella corrispondente e supporta il ricollegamento', () => {
    const tables: RawTableData[] = [
      {
        id: 'gen',
        rows: [
          [c('GIORNO 1'), c('GIORNO 2'), c('GIORNO 3'), c('GIORNO 4')],
          [c('SPINTA MANUBRI\nSCHEMA'), c('REMATORE\n4X8'), c('MILITARY\n3X6'), c('POLPACCI\n3X15')],
        ],
      },
      {
        id: 'sub',
        rows: [
          [c('SETTIMANA'), c('VARIANTE EXTRA')],
          [c('1'), c('60% 5X3s')],
        ],
      },
    ];

    const preview = buildImportPreview(tables, 'test_link.pdf');
    const orphan = preview.exercises.find((e) => e.name === 'SPINTA MANUBRI')!;
    assert.equal(orphan.linkedSubtableId, undefined);
    assert.ok(orphan.warnings.some((w) => w.includes('Nessuna sottotabella')));

    const relinked = relinkExerciseToSubtable(orphan, preview.subtables[0]);
    assert.equal(relinked.isSchema, true);
    assert.equal(relinked.variant, 'VARIANTE EXTRA');
    assert.equal(relinked.weekSchemes?.[1].displayScheme, '3×5 · 60%');
    assert.equal(relinked.warnings.length, 0);

    const unlinked = relinkExerciseToSubtable(relinked, undefined);
    assert.equal(unlinked.isSchema, false);
    assert.equal(unlinked.linkedSubtableId, undefined);
  });
});
