import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDraftKey,
  extractRestSecondsFromText,
  findDraftForSlot,
  findLastTopSetInScope,
  isSameActiveSlot,
  markSessionAsSkippedWithNullWeights,
  recalculateDraftTargets,
} from '../src/utils/sessions.ts';
import { computeRemainingSeconds, formatRestTime } from '../src/utils/restTimer.ts';
import { getLatestMaxes, resolveEffectiveMax } from '../src/utils/weights.ts';
import type { MaxRecord, WorkoutSession } from '../src/types.ts';

function makeDraft(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'draft_1',
    date: '2026-03-10',
    day: 1,
    week: 1,
    programId: 'prog_a',
    programName: 'Scheda A',
    startedAt: '2026-03-10T10:00:00.000Z',
    status: 'in_progress',
    exercises: [
      {
        exerciseId: 'ex_sq',
        name: 'Squat esempio',
        lift: 'squat',
        rawScheme: '3×5 · 75%',
        notes: 'Nota personale',
        snapshotMaxKg: 140,
        snapshotMaxSource: 'squat',
        snapshotRoundingStep: 2.5,
        sets: [
          {
            id: 'set_1',
            completed: true,
            repsLabel: '5',
            percent: 75,
            percentRef: '1rm',
            targetKg: 105,
            actualKg: 102.5,
          },
          {
            id: 'set_2',
            completed: false,
            repsLabel: '5',
            percent: 75,
            percentRef: '1rm',
            targetKg: 105,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('gestione bozze multiple per scheda + settimana + giorno', () => {
  it('distingue correttamente bozze di schede, settimane e giorni diversi', () => {
    const d1 = makeDraft({ id: 'd_a_w1_d1', programId: 'prog_a', week: 1, day: 1 });
    const d2 = makeDraft({ id: 'd_a_w1_d2', programId: 'prog_a', week: 1, day: 2 });
    const d3 = makeDraft({ id: 'd_a_w2_d1', programId: 'prog_a', week: 2, day: 1 });
    const d4 = makeDraft({ id: 'd_b_w1_d1', programId: 'prog_b', week: 1, day: 1 });
    const completed = makeDraft({
      id: 'c_a_w1_d3',
      programId: 'prog_a',
      week: 1,
      day: 3,
      status: 'completed',
    });

    const list = [d1, d2, d3, d4, completed];

    assert.equal(buildDraftKey('prog_a', 1, 1), 'prog_a::w1::d1');
    assert.equal(findDraftForSlot(list, 'prog_a', 1, 1)?.id, 'd_a_w1_d1');
    assert.equal(findDraftForSlot(list, 'prog_a', 1, 2)?.id, 'd_a_w1_d2');
    assert.equal(findDraftForSlot(list, 'prog_a', 2, 1)?.id, 'd_a_w2_d1');
    assert.equal(findDraftForSlot(list, 'prog_b', 1, 1)?.id, 'd_b_w1_d1');
    // Le sedute concluse non vengono mai restituite come bozze
    assert.equal(findDraftForSlot(list, 'prog_a', 1, 3), undefined);
    // Verifica identità dello slot attivo (per no-op su tap del giorno attivo)
    assert.equal(isSameActiveSlot(d1, 'prog_a', 1, 1), true);
    assert.equal(isSameActiveSlot(d1, 'prog_a', 1, 2), false);
    assert.equal(isSameActiveSlot(d1, 'prog_a', 2, 1), false);
    assert.equal(isSameActiveSlot(d1, 'prog_b', 1, 1), false);
  });
});

describe('ricalcolo massimali su bozze e validità storica per data', () => {
  it('ricalcola solo targetKg e snapshot nelle bozze senza toccare actualKg, note, spunte o sedute concluse', () => {
    const draft = makeDraft();
    const completed = makeDraft({ id: 'done_1', status: 'completed' });
    const newMaxes: MaxRecord[] = [{ id: 'm1', lift: 'squat', weight: 160, date: '2026-03-01' }];

    const updatedDraft = recalculateDraftTargets(draft, newMaxes, 5, {});
    const ex = updatedDraft.exercises[0];

    // 75% di 160 = 120 kg (arrotondato a 5)
    assert.equal(ex.snapshotMaxKg, 160);
    assert.equal(ex.snapshotRoundingStep, 5);
    assert.equal(ex.sets[0].targetKg, 120);
    assert.equal(ex.sets[1].targetKg, 120);

    // Pesi scritti, note e spunte restano intatti
    assert.equal(ex.sets[0].actualKg, 102.5);
    assert.equal(ex.sets[0].completed, true);
    assert.equal(ex.sets[1].completed, false);
    assert.equal(ex.notes, 'Nota personale');

    // Una seduta conclusa non viene mai toccata
    const untouchedCompleted = recalculateDraftTargets(completed, newMaxes, 5, {});
    assert.equal(untouchedCompleted, completed);
    assert.equal(untouchedCompleted.exercises[0].sets[0].targetKg, 105);
  });

  it('risolve il massimale valido in una data passata', () => {
    const maxes: MaxRecord[] = [
      { id: 'm1', lift: 'squat', weight: 140, date: '2026-01-10' },
      { id: 'm2', lift: 'squat', weight: 160, date: '2026-03-01' },
    ];

    assert.equal(getLatestMaxes(maxes, '2025-12-31').squat, undefined);
    assert.equal(getLatestMaxes(maxes, '2026-02-15').squat?.weight, 140);
    assert.equal(getLatestMaxes(maxes, '2026-03-01').squat?.weight, 160);

    const past = resolveEffectiveMax('Squat pausa', undefined, 'squat', maxes, {}, '2026-02-15');
    assert.equal(past.maxKg, 140);
  });
});

describe('ricerca top set per scheda, variante e settimane <= corrente', () => {
  it('trova il top set solo nella stessa scheda, stessa variante e fino alla settimana corrente', () => {
    const sessions: WorkoutSession[] = [
      // Altra scheda (da ignorare)
      {
        id: 's_other_prog',
        date: '2026-03-05',
        day: 1,
        week: 1,
        programId: 'prog_b',
        startedAt: '2026-03-05T10:00:00.000Z',
        completedAt: '2026-03-05T11:00:00.000Z',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'e1',
            name: 'Squat variante A',
            lift: 'squat',
            rawScheme: '1×6@7',
            notes: '',
            sets: [{ id: 'x1', completed: true, repsLabel: '6', rpe: '7', isTopSet: true, actualKg: 200 }],
          },
        ],
      },
      // Stessa scheda ma variante diversa (da ignorare)
      {
        id: 's_other_var',
        date: '2026-03-06',
        day: 1,
        week: 1,
        programId: 'prog_a',
        startedAt: '2026-03-06T10:00:00.000Z',
        completedAt: '2026-03-06T11:00:00.000Z',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'e2',
            name: 'Squat variante A',
            variant: 'BOX',
            lift: 'squat',
            rawScheme: '1×6@7',
            notes: '',
            sets: [{ id: 'x2', completed: true, repsLabel: '6', rpe: '7', isTopSet: true, actualKg: 180 }],
          },
        ],
      },
      // Settimana futura (da ignorare cercando per sett. 2)
      {
        id: 's_future',
        date: '2026-03-25',
        day: 1,
        week: 4,
        programId: 'prog_a',
        startedAt: '2026-03-25T10:00:00.000Z',
        completedAt: '2026-03-25T11:00:00.000Z',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'e3',
            name: 'Squat variante A',
            lift: 'squat',
            rawScheme: '1×6@7',
            notes: '',
            sets: [{ id: 'x3', completed: true, repsLabel: '6', rpe: '7', isTopSet: true, actualKg: 130 }],
          },
        ],
      },
      // Corrispondenza valida: stessa scheda, stessa variante, sett. 1
      {
        id: 's_valid',
        date: '2026-03-01',
        day: 1,
        week: 1,
        programId: 'prog_a',
        startedAt: '2026-03-01T10:00:00.000Z',
        completedAt: '2026-03-01T11:00:00.000Z',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'e4',
            name: 'Squat variante A',
            lift: 'squat',
            rawScheme: '1×6@7 + 2×6 · 90%',
            notes: '',
            sets: [{ id: 'x4', completed: true, repsLabel: '6', rpe: '7', isTopSet: true, actualKg: 100 }],
          },
        ],
      },
    ];

    const info = findLastTopSetInScope(sessions, {
      programId: 'prog_a',
      name: 'Squat variante A',
      currentWeek: 2,
    });

    assert.ok(info);
    assert.equal(info.weightKg, 100);
    assert.equal(info.week, 1);
    assert.equal(info.sourceLabel, '6@7: 100 kg, sett. 1');
  });
});

describe('estrazione recupero esplicito e calcolo timer su orario di fine', () => {
  it('estrae solo recuperi espliciti senza inventarli', () => {
    assert.equal(extractRestSecondsFromText('recupero 2 min'), 120);
    assert.equal(extractRestSecondsFromText("rec 1'30\""), 90);
    assert.equal(extractRestSecondsFromText('rest 90s'), 90);
    assert.equal(extractRestSecondsFromText('USA IL PESO DEL 6@7'), undefined);
    assert.equal(extractRestSecondsFromText(undefined), undefined);
  });

  it('calcola il tempo residuo in modo accurato dopo blocco schermo', () => {
    const start = 1_000_000;
    const endAt = start + 120 * 1000;
    assert.equal(computeRemainingSeconds(endAt, start), 120);
    assert.equal(computeRemainingSeconds(endAt, start + 45_200), 75);
    assert.equal(computeRemainingSeconds(endAt, start + 130_000), 0);
    assert.equal(formatRestTime(120), '2:00');
    assert.equal(formatRestTime(75), '1:15');
  });
});

describe('seduta non svolta segnata come fatta con pesi null', () => {
  it('imposta status completed, skipped true e actualKg null su tutte le serie', () => {
    const draft = makeDraft();
    const skipped = markSessionAsSkippedWithNullWeights(draft, '2026-03-11T09:00:00.000Z');

    assert.equal(skipped.status, 'completed');
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.completedAt, '2026-03-11T09:00:00.000Z');
    assert.equal(skipped.exercises[0].topSetKg, undefined);
    assert.equal(skipped.exercises[0].sets[0].actualKg, null);
    assert.equal(skipped.exercises[0].sets[1].actualKg, null);
    assert.equal(skipped.exercises[0].sets[0].completed, false);
  });

  it('non viene usata dalla ricerca del top set di riferimento', () => {
    const skipped = markSessionAsSkippedWithNullWeights(
      makeDraft({
        id: 'skip_1',
        programId: 'prog_a',
        week: 2,
        exercises: [
          {
            exerciseId: 'ex_sq',
            name: 'Squat variante A',
            lift: 'squat',
            rawScheme: '1×6@7',
            notes: '',
            topSetKg: 140,
            sets: [{ id: 's1', completed: true, repsLabel: '6', rpe: '7', isTopSet: true, actualKg: 140 }],
          },
        ],
      })
    );
    assert.equal(
      findLastTopSetInScope([skipped], {
        programId: 'prog_a',
        name: 'Squat variante A',
        currentWeek: 2,
      }),
      undefined
    );
  });
});
