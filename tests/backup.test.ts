import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_APP_ID,
  BACKUP_REMINDER_DAYS,
  BACKUP_VERSION,
  DEFAULT_REST_SEC,
  DEFAULT_SETTINGS,
  buildBackupPayload,
  daysSinceBackup,
  mergeSettingsForImport,
  parseBackupJSON,
  sanitizeSettings,
  serializeBackupJSON,
  shouldRemindBackup,
  summarizeBackupPayload,
  validateBackupPayload,
} from '../src/utils/backup.ts';
import type { AppDataSnapshot } from '../src/utils/backup.ts';

function createSampleSnapshot(): AppDataSnapshot {
  return {
    programs: [
      {
        id: 'prog_demo_1',
        name: 'Blocco Base Inventato',
        importedAt: '2026-03-01T10:00:00.000Z',
        sourceFileName: 'esempio.docx',
        totalWeeks: 4,
        activeWeek: 2,
        dayLabels: { 1: 'Giorno 1', 2: 'Giorno 2', 3: 'Giorno 3', 4: 'Giorno 4' },
        exercises: [
          {
            id: 'ex_demo_1',
            day: 1,
            order: 0,
            name: 'Squat esempio',
            isSchema: false,
            lift: 'squat',
            baseSchemeRaw: '4X5',
            warnings: [],
          },
        ],
        subtables: [],
      },
    ],
    sessions: [
      {
        id: 'ses_demo_1',
        date: '2026-03-02',
        day: 1,
        week: 1,
        programId: 'prog_demo_1',
        programName: 'Blocco Base Inventato',
        startedAt: '2026-03-02T17:00:00.000Z',
        completedAt: '2026-03-02T18:10:00.000Z',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'ex_demo_1',
            name: 'Squat esempio',
            lift: 'squat',
            rawScheme: '4×5',
            notes: 'Facile',
            sets: [{ id: 's1', completed: true, repsLabel: '5', actualKg: 100 }],
          },
        ],
      },
    ],
    maxes: [{ id: 'max_demo_1', lift: 'squat', weight: 140, date: '2026-03-01' }],
    settings: {
      theme: 'light',
      roundingStep: 5,
      defaultRestSec: 150,
      variantOverrides: {
        'squat esempio': { lift: 'squat', customMaxKg: 130 },
      },
      activeProgramId: 'prog_demo_1',
      lastCompletedDay: 1,
      lastBackupAt: '2026-03-05T09:00:00.000Z',
    },
  };
}

describe('esportazione e importazione backup JSON', () => {
  it('esporta e rilegge fedelmente uno snapshot completo (round-trip)', () => {
    const snap = createSampleSnapshot();
    const fixedDate = '2026-03-10T12:00:00.000Z';
    const json = serializeBackupJSON(snap, fixedDate);
    const parsed = parseBackupJSON(json);

    assert.equal(parsed.app, BACKUP_APP_ID);
    assert.equal(parsed.version, BACKUP_VERSION);
    assert.equal(parsed.exportedAt, fixedDate);
    assert.deepEqual(parsed.programs, snap.programs);
    assert.deepEqual(parsed.sessions, snap.sessions);
    assert.deepEqual(parsed.maxes, snap.maxes);
    assert.deepEqual(parsed.settings, snap.settings);
  });

  it('valida campo app, versione e struttura di sedute, esercizi e serie', () => {
    assert.throws(() => parseBackupJSON('{non-valido'), /non contiene JSON valido/);
    assert.throws(() => validateBackupPayload(null), /non valido/);
    assert.throws(
      () => validateBackupPayload({ app: 'altro', version: 1, programs: [], sessions: [], maxes: [] }),
      /campo "app"/
    );
    assert.throws(
      () => validateBackupPayload({ app: 'ghisa', version: 99, programs: [], sessions: [], maxes: [] }),
      /Versione backup non supportata/
    );
    assert.throws(
      () => validateBackupPayload({ app: 'ghisa', version: 1, programs: [] }),
      /Struttura backup non riconosciuta/
    );
    assert.throws(
      () =>
        validateBackupPayload({
          app: 'ghisa',
          version: 1,
          programs: [{}],
          sessions: [],
          maxes: [],
        }),
      /scheda #1 senza identificativo valido/
    );
    assert.throws(
      () =>
        validateBackupPayload({
          app: 'ghisa',
          version: 1,
          programs: [],
          sessions: [{ id: 's1', date: '2026-03-01', day: 1, week: 1, status: 'completed', exercises: [{}] }],
          maxes: [],
        }),
      /exerciseId/
    );
    assert.throws(
      () =>
        validateBackupPayload({
          app: 'ghisa',
          version: 1,
          programs: [],
          sessions: [
            {
              id: 's1',
              date: '2026-03-01',
              day: 1,
              week: 1,
              status: 'completed',
              exercises: [
                {
                  exerciseId: 'e1',
                  name: 'Test',
                  lift: 'squat',
                  rawScheme: '3×5',
                  notes: '',
                  sets: [{ id: 'set1', completed: 'si', repsLabel: '5' }],
                },
              ],
            },
          ],
          maxes: [],
        }),
      /completed/
    );
    assert.throws(
      () =>
        validateBackupPayload({
          app: 'ghisa',
          version: 1,
          programs: [],
          sessions: [],
          maxes: [{ id: 'm1', lift: 'squat', weight: -10, date: '2026-03-01' }],
        }),
      /peso non valido/
    );
    assert.doesNotThrow(() =>
      validateBackupPayload({
        app: 'ghisa',
        version: 1,
        programs: [],
        sessions: [
          {
            id: 's_skip',
            date: '2026-03-02',
            day: 2,
            week: 1,
            status: 'completed',
            skipped: true,
            exercises: [
              {
                exerciseId: 'e1',
                name: 'Test',
                lift: 'squat',
                rawScheme: '3×5',
                notes: '',
                sets: [{ id: 'set1', completed: false, repsLabel: '5', actualKg: null }],
              },
            ],
          },
        ],
        maxes: [],
      })
    );
  });

  it('riepiloga correttamente i contenuti del backup e segnala file vuoto', () => {
    const filled = summarizeBackupPayload(buildBackupPayload(createSampleSnapshot()));
    assert.deepEqual(filled, {
      programsCount: 1,
      sessionsCount: 1,
      maxesCount: 1,
      isEmpty: false,
    });

    const empty = summarizeBackupPayload(
      buildBackupPayload({
        programs: [],
        sessions: [],
        maxes: [],
        settings: DEFAULT_SETTINGS,
      })
    );
    assert.deepEqual(empty, {
      programsCount: 0,
      sessionsCount: 0,
      maxesCount: 0,
      isEmpty: true,
    });
  });

  it('sanitizza impostazioni non valide e gestisce defaultRestSec e lastBackupAt', () => {
    const safe = sanitizeSettings({
      theme: 'purple',
      roundingStep: -2,
      defaultRestSec: -50,
      soundEnabled: false,
      lastCompletedDay: 9,
      lastBackupAt: 'data-errata',
      variantOverrides: {
        ok: { lift: 'panca', customMaxKg: 95 },
        invalid: { lift: 'altro', customMaxKg: -10 },
      },
    });

    assert.equal(safe.theme, DEFAULT_SETTINGS.theme);
    assert.equal(safe.roundingStep, DEFAULT_SETTINGS.roundingStep);
    assert.equal(safe.defaultRestSec, DEFAULT_REST_SEC);
    assert.equal('soundEnabled' in safe, false);
    assert.equal(safe.lastCompletedDay, undefined);
    assert.equal(safe.lastBackupAt, undefined);
    assert.deepEqual(safe.variantOverrides, {
      ok: { lift: 'panca', customMaxKg: 95 },
    });
  });

  it('calcola il promemoria backup dopo 14 giorni', () => {
    const nowMs = Date.parse('2026-03-20T12:00:00.000Z');
    assert.equal(shouldRemindBackup(undefined, false, nowMs), false);
    assert.equal(shouldRemindBackup(undefined, true, nowMs), true);
    assert.equal(daysSinceBackup('2026-03-10T12:00:00.000Z', nowMs), 10);
    assert.equal(shouldRemindBackup('2026-03-10T12:00:00.000Z', true, nowMs), false);
    assert.equal(BACKUP_REMINDER_DAYS, 14);
    assert.equal(shouldRemindBackup('2026-03-06T12:00:00.000Z', true, nowMs), true);
  });

  it('unisce o sostituisce le impostazioni correttamente in base alla modalità', () => {
    const payload = buildBackupPayload(createSampleSnapshot());

    const replaced = mergeSettingsForImport(
      {
        theme: 'dark',
        roundingStep: 1,
        defaultRestSec: 90,
        variantOverrides: { vecchia: { customMaxKg: 80 } },
      },
      payload.settings,
      'replace'
    );
    assert.equal(replaced.theme, 'light');
    assert.equal(replaced.roundingStep, 5);
    assert.equal(replaced.defaultRestSec, 150);
    assert.deepEqual(replaced.variantOverrides, payload.settings.variantOverrides);

    const merged = mergeSettingsForImport(
      {
        theme: 'dark',
        roundingStep: 2.5,
        defaultRestSec: 90,
        variantOverrides: { locale: { customMaxKg: 80 } },
      },
      payload.settings,
      'merge'
    );
    assert.equal(merged.theme, 'dark');
    assert.equal(merged.roundingStep, 2.5);
    assert.equal(merged.defaultRestSec, 90);
    assert.deepEqual(merged.variantOverrides, {
      'squat esempio': { lift: 'squat', customMaxKg: 130 },
      locale: { customMaxKg: 80 },
    });
  });
});
