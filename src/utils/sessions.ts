import type {
  CoreLift,
  DayNumber,
  LiftKey,
  LoggedExercise,
  MaxRecord,
  VariantOverride,
  WorkoutSession,
} from '../types';
import { calcWeightFromPercent, formatKg, normalizeVariantKey, resolveEffectiveMax } from './weights';

/**
 * Chiave logica univoca per identificare una bozza di allenamento:
 * combinazione di scheda + settimana + giorno.
 */
export function buildDraftKey(programId: string | undefined, week: number, day: DayNumber): string {
  return `${programId ?? '__free__'}::w${week}::d${day}`;
}

/**
 * Trova una bozza esistente per la combinazione scheda + settimana + giorno.
 * Non modifica né sovrascrive mai le bozze.
 */
export function findDraftForSlot(
  sessions: WorkoutSession[],
  programId: string | undefined,
  week: number,
  day: DayNumber
): WorkoutSession | undefined {
  const targetKey = buildDraftKey(programId, week, day);
  return sessions.find(
    (s) =>
      s.status === 'in_progress' &&
      buildDraftKey(s.programId, s.week, s.day) === targetKey
  );
}

/**
 * Ritorna true se il giorno/settimana/scheda selezionati corrispondono già alla bozza attiva.
 */
export function isSameActiveSlot(
  draft: WorkoutSession | undefined,
  programId: string | undefined,
  week: number,
  day: DayNumber
): boolean {
  if (!draft) return false;
  return buildDraftKey(draft.programId, draft.week, draft.day) === buildDraftKey(programId, week, day);
}

export interface FoundTopSetInfo {
  weightKg: number;
  sourceLabel: string;
  week: number;
  date: string;
}

/**
 * Estrae peso e descrizione (es. "6@7") del top set da un esercizio registrato.
 */
export function extractTopSetDetails(ex: LoggedExercise): { weightKg: number; label: string } | undefined {
  const rpeSet = ex.sets.find(
    (s) =>
      (s.isTopSet || (Boolean(s.rpe) && s.percent === undefined)) &&
      typeof s.actualKg === 'number' &&
      s.actualKg > 0
  );
  if (rpeSet && typeof rpeSet.actualKg === 'number') {
    const label =
      rpeSet.repsLabel && rpeSet.repsLabel !== '—' && rpeSet.rpe
        ? `${rpeSet.repsLabel}@${rpeSet.rpe}`
        : rpeSet.rpe
          ? `@${rpeSet.rpe}`
          : 'Top set';
    return { weightKg: rpeSet.actualKg, label };
  }
  if (ex.topSetKg !== undefined && ex.topSetKg > 0) {
    return {
      weightKg: ex.topSetKg,
      label: 'Top set',
    };
  }
  return undefined;
}

/**
 * Cerca il peso di riferimento del top set SOLO:
 * - nella stessa scheda (stesso programId)
 * - nella stessa variante esatta (nome + variante normalizzati)
 * - nelle settimane precedenti o in quella corrente (week <= currentWeek)
 */
export function findLastTopSetInScope(
  sessions: WorkoutSession[],
  params: {
    programId?: string;
    name: string;
    variant?: string;
    currentWeek: number;
    excludeSessionId?: string;
  }
): FoundTopSetInfo | undefined {
  const targetKey = normalizeVariantKey(params.name, params.variant);
  const candidates = sessions
    .filter((s) => {
      if (s.status !== 'completed' || s.skipped) return false;
      if (params.excludeSessionId && s.id === params.excludeSessionId) return false;
      if (params.programId !== undefined) {
        if (s.programId !== params.programId) return false;
      } else if (s.programId !== undefined) {
        return false;
      }
      return s.week <= params.currentWeek;
    })
    .sort((a, b) => {
      if (a.week !== b.week) return b.week - a.week;
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt);
    });

  for (const s of candidates) {
    const match = s.exercises.find(
      (e) => normalizeVariantKey(e.name, e.variant) === targetKey
    );
    if (!match) continue;
    const found = extractTopSetDetails(match);
    if (!found) continue;
    return {
      weightKg: found.weightKg,
      sourceLabel: `${found.label}: ${formatKg(found.weightKg)} kg, sett. ${s.week}`,
      week: s.week,
      date: s.date,
    };
  }

  return undefined;
}

/**
 * Ricalcola i soli kg previsti (targetKg e snapshot massimale/arrotondamento)
 * per una singola bozza in corso.
 * NON modifica mai pesi scritti (actualKg), note, spunte (completed) o sedute concluse.
 */
export function recalculateDraftTargets(
  session: WorkoutSession,
  maxes: MaxRecord[],
  roundingStep: number,
  variantOverrides: Record<string, VariantOverride>,
  exerciseLookup?: Map<string, { name: string; variant?: string; lift: LiftKey }>
): WorkoutSession {
  if (session.status !== 'in_progress') {
    return session;
  }

  let changed = false;
  const exercises = session.exercises.map((ex) => {
    const base = exerciseLookup?.get(ex.exerciseId);
    const lookupName = base?.name ?? ex.name;
    const lookupVariant = base?.variant ?? ex.variant;
    const lookupLift: LiftKey = base?.lift ?? ex.lift;

    const resolved = resolveEffectiveMax(
      lookupName,
      lookupVariant,
      lookupLift,
      maxes,
      variantOverrides,
      session.date
    );

    const nextSets = ex.sets.map((s) => {
      if (s.percent === undefined) return s;
      let nextTarget: number | undefined = s.targetKg;
      if (s.percentRef === '1rm') {
        nextTarget = resolved.maxKg
          ? calcWeightFromPercent(resolved.maxKg, s.percent, roundingStep)
          : undefined;
      } else if (s.percentRef === 'topset') {
        nextTarget =
          ex.topSetKg && ex.topSetKg > 0
            ? calcWeightFromPercent(ex.topSetKg, s.percent, roundingStep)
            : undefined;
      }
      if (nextTarget !== s.targetKg) {
        changed = true;
        return { ...s, targetKg: nextTarget };
      }
      return s;
    });

    const metaChanged =
      ex.snapshotMaxKg !== resolved.maxKg ||
      ex.snapshotMaxSource !== (resolved.source as 'custom' | CoreLift | 'none') ||
      ex.snapshotRoundingStep !== roundingStep;

    if (!metaChanged && !nextSets.some((s, i) => s !== ex.sets[i])) {
      return ex;
    }

    changed = true;
    return {
      ...ex,
      sets: nextSets,
      snapshotMaxKg: resolved.maxKg,
      snapshotMaxSource: resolved.source,
      snapshotRoundingStep: roundingStep,
    };
  });

  if (!changed) return session;
  return { ...session, exercises };
}

/**
 * Estrae una indicazione esplicita di recupero (in secondi) dal testo di note/indicazioni
 * senza mai modificare o alterare il parsing degli schemi serie/ripetizioni e senza inventare valori.
 * Esempi riconosciuti: "rec 90\"", "recupero 2'", "rest 120s", "pausa 1'30\"", "recupero 2 min".
 */
export function extractRestSecondsFromText(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const minSecMatch = text.match(
    /\b(?:recupero|rec\.?|rest|pausa)\s*[:=]?\s*(\d{1,2})\s*(?:'|m|min)\s*(\d{1,2})?\s*(?:"|s|sec)?\b/i
  );
  if (minSecMatch) {
    const mins = Number(minSecMatch[1]);
    const secs = minSecMatch[2] ? Number(minSecMatch[2]) : 0;
    const total = mins * 60 + secs;
    if (Number.isFinite(total) && total > 0 && total <= 1800) {
      return total;
    }
  }
  const secMatch = text.match(
    /\b(?:recupero|rec\.?|rest|pausa)\s*[:=]?\s*(\d{1,4})\s*(?:"|s|sec\.?)\b/i
  );
  if (secMatch) {
    const total = Number(secMatch[1]);
    if (Number.isFinite(total) && total > 0 && total <= 1800) {
      return total;
    }
  }
  return undefined;
}

/**
 * Converte una seduta in completata ("saltata / non svolta") impostando
 * esplicitamente actualKg a null su tutte le serie senza toccare le sedute già salvate.
 */
export function markSessionAsSkippedWithNullWeights(
  session: WorkoutSession,
  completedAt = new Date().toISOString()
): WorkoutSession {
  return {
    ...session,
    status: 'completed',
    skipped: true,
    completedAt,
    sessionNote: session.sessionNote?.trim() || 'Allenamento non svolto (segnato come fatto)',
    exercises: session.exercises.map((ex) => ({
      ...ex,
      topSetKg: undefined,
      topSetSource: undefined,
      sets: ex.sets.map((s) => ({
        ...s,
        completed: false,
        actualKg: null,
      })),
    })),
  };
}
