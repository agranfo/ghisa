import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearAllData,
  deleteMaxRecord,
  deleteProgram,
  deleteSession,
  exportBackupJSON,
  importBackupData,
  loadAllData,
  saveMaxRecord,
  saveProgram,
  saveSession,
  saveSettings,
} from '../db';
import { DEFAULT_SETTINGS, parseBackupJSON } from '../utils/backup';
import { expandSetPrescription, resolveExercisePresentation } from '../parsers/schemeParser';
import type {
  AppSettings,
  CoreLift,
  DayNumber,
  LiftKey,
  LoggedExercise,
  LoggedSet,
  MaxRecord,
  VariantOverride,
  WorkoutProgram,
  WorkoutSession,
} from '../types';
import { createId, todayISO } from '../utils/dates';
import {
  extractRestSecondsFromText,
  extractTopSetDetails,
  findDraftForSlot,
  findLastTopSetInScope,
  markSessionAsSkippedWithNullWeights,
  recalculateDraftTargets,
} from '../utils/sessions';
import {
  calcWeightFromPercent,
  formatKg,
  getLatestMaxes,
  normalizeVariantKey,
  resolveEffectiveMax,
} from '../utils/weights';

export interface PreviousExerciseLog {
  date: string;
  day: DayNumber;
  week: number;
  notes: string;
  topSetKg?: number;
  setWeights: (number | undefined)[];
  summary: string;
}

export interface ExerciseHistoryEntry {
  sessionId: string;
  date: string;
  day: DayNumber;
  week: number;
  rawScheme: string;
  topSetKg?: number;
  setWeights: number[];
  notes: string;
}

export interface ExerciseHistoryGroup {
  key: string;
  name: string;
  variant?: string;
  latestKg?: number;
  bestKg?: number;
  lastDate: string;
  entries: ExerciseHistoryEntry[];
}

export interface CompleteSessionResult {
  weekAdvancedTo?: number;
  programFinished?: boolean;
}

interface AppDataContextValue {
  ready: boolean;
  storagePersisted: boolean | null;
  programs: WorkoutProgram[];
  activeProgram: WorkoutProgram | undefined;
  sessions: WorkoutSession[];
  activeDraft: WorkoutSession | undefined;
  drafts: WorkoutSession[];
  maxes: MaxRecord[];
  latestMaxes: Record<CoreLift, MaxRecord | undefined>;
  settings: AppSettings;
  suggestedNextDay: DayNumber;
  getWeekProgress: (week: number) => { completedDays: DayNumber[]; count: number };
  getDraftForSlot: (day: DayNumber, week?: number, programId?: string) => WorkoutSession | undefined;
  // Actions
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  setVariantOverride: (key: string, override: VariantOverride | null) => Promise<void>;
  addOrUpdateProgram: (program: WorkoutProgram) => Promise<void>;
  selectActiveProgram: (programId: string) => Promise<void>;
  setActiveWeek: (programId: string, week: number) => Promise<void>;
  removeProgram: (id: string) => Promise<void>;
  startOrSwitchSession: (day: DayNumber, week?: number) => Promise<WorkoutSession>;
  clearActiveDraftSelection: () => void;
  updateDraft: (session: WorkoutSession) => Promise<void>;
  completeSession: (session: WorkoutSession) => Promise<CompleteSessionResult>;
  markDayAsSkipped: (
    day: DayNumber,
    week: number,
    existingDraft?: WorkoutSession
  ) => Promise<CompleteSessionResult>;
  discardDraft: (id: string) => Promise<void>;
  savePastSession: (session: WorkoutSession) => Promise<void>;
  removeSession: (id: string) => Promise<void>;
  addMax: (lift: CoreLift, weight: number, date?: string, note?: string) => Promise<void>;
  removeMax: (id: string) => Promise<void>;
  getPreviousWeekLogForExercise: (
    name: string,
    variant: string | undefined,
    day: DayNumber,
    currentWeek: number,
    excludeSessionId?: string
  ) => PreviousExerciseLog | undefined;
  getAllExerciseHistory: () => ExerciseHistoryGroup[];
  buildExercisesForDay: (
    program: WorkoutProgram,
    day: DayNumber,
    week: number,
    asOfDate?: string
  ) => LoggedExercise[];
  exportJSON: (markBackupDate?: boolean) => Promise<string>;
  importJSON: (jsonText: string, mode: 'replace' | 'merge') => Promise<void>;
  resetAllData: () => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function summarizeWeights(ex: LoggedExercise): string {
  const actuals = ex.sets
    .map((s) => s.actualKg)
    .filter((w): w is number => typeof w === 'number' && w > 0);

  if (actuals.length === 0) {
    return ex.topSetKg ? `${formatKg(ex.topSetKg)} kg` : '';
  }

  const allSame = actuals.every((w) => w === actuals[0]);
  if (allSame) {
    return `${formatKg(actuals[0])} kg`;
  }
  return `${actuals.map(formatKg).join(' / ')} kg`;
}

function buildExerciseLookup(programs: WorkoutProgram[]): Map<string, { name: string; variant?: string; lift: LiftKey }> {
  const map = new Map<string, { name: string; variant?: string; lift: LiftKey }>();
  for (const p of programs) {
    for (const ex of p.exercises) {
      map.set(ex.id, { name: ex.name, variant: ex.variant, lift: ex.lift });
    }
  }
  return map;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [programs, setPrograms] = useState<WorkoutProgram[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [maxes, setMaxes] = useState<MaxRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Ref aggiornati per evitare stale closure durante ricalcoli e switch rapidi
  const sessionsRef = useRef<WorkoutSession[]>([]);
  const maxesRef = useRef<MaxRecord[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const programsRef = useRef<WorkoutProgram[]>([]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);
  useEffect(() => {
    maxesRef.current = maxes;
  }, [maxes]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    programsRef.current = programs;
  }, [programs]);

  const refresh = useCallback(async () => {
    const data = await loadAllData();
    setPrograms(data.programs);
    setSessions(data.sessions);
    setMaxes(data.maxes);
    setSettings(data.settings);
    programsRef.current = data.programs;
    sessionsRef.current = data.sessions;
    maxesRef.current = data.maxes;
    settingsRef.current = data.settings;

    const firstDraft = data.sessions.find((s) => s.status === 'in_progress');
    setActiveDraftId((prev) =>
      prev && data.sessions.some((s) => s.id === prev && s.status === 'in_progress')
        ? prev
        : (firstDraft?.id ?? null)
    );
    setReady(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Richiede persistenza storage al browser (gestisce rifiuto o non supporto)
  useEffect(() => {
    let active = true;
    const requestPersist = async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
          if (active) setStoragePersisted(null);
          return;
        }
        const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        if (already) {
          if (active) setStoragePersisted(true);
          return;
        }
        const granted = await navigator.storage.persist();
        if (active) setStoragePersisted(granted);
      } catch {
        if (active) setStoragePersisted(false);
      }
    };
    void requestPersist();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#111214' : '#F4F4F2');
    }
  }, [settings.theme]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === settings.activeProgramId) ?? programs[0],
    [programs, settings.activeProgramId]
  );

  const drafts = useMemo(
    () => sessions.filter((s) => s.status === 'in_progress'),
    [sessions]
  );

  const activeDraft = useMemo(
    () =>
      (activeDraftId
        ? sessions.find((s) => s.id === activeDraftId && s.status === 'in_progress')
        : undefined) ??
      (activeProgram
        ? drafts.find(
            (s) => s.programId === activeProgram.id && s.week === activeProgram.activeWeek
          )
        : undefined) ??
      drafts[0],
    [activeDraftId, sessions, drafts, activeProgram]
  );

  const latestMaxes = useMemo(() => getLatestMaxes(maxes), [maxes]);

  const getWeekProgress = useCallback(
    (week: number): { completedDays: DayNumber[]; count: number } => {
      const done = new Set<DayNumber>();
      for (const s of sessions) {
        if (s.status !== 'completed') continue;
        if (activeProgram && s.programId && s.programId !== activeProgram.id) continue;
        if (s.week === week) {
          done.add(s.day);
        }
      }
      const completedDays = ([1, 2, 3, 4] as DayNumber[]).filter((d) => done.has(d));
      return { completedDays, count: completedDays.length };
    },
    [sessions, activeProgram]
  );

  const getDraftForSlot = useCallback(
    (day: DayNumber, week?: number, programId?: string): WorkoutSession | undefined => {
      const targetProgramId = programId ?? activeProgram?.id;
      const targetWeek = week ?? activeProgram?.activeWeek ?? 1;
      return findDraftForSlot(sessions, targetProgramId, targetWeek, day);
    },
    [sessions, activeProgram]
  );

  const suggestedNextDay: DayNumber = useMemo(() => {
    if (activeProgram) {
      const { completedDays } = getWeekProgress(activeProgram.activeWeek);
      const nextMissing = ([1, 2, 3, 4] as DayNumber[]).find((d) => !completedDays.includes(d));
      if (nextMissing) return nextMissing;
    }
    const completed = sessions.filter((s) => s.status === 'completed');
    const lastDay = completed[0]?.day ?? settings.lastCompletedDay;
    if (!lastDay) return 1;
    return ((lastDay % 4) + 1) as DayNumber;
  }, [activeProgram, getWeekProgress, sessions, settings.lastCompletedDay]);

  // Ricalcola i soli kg target (mai pesi scritti, note, spunte né sedute concluse) su tutte le bozze aperte
  const recalculateAllDrafts = useCallback(
    async (
      nextMaxes: MaxRecord[],
      nextRoundingStep: number,
      nextOverrides: Record<string, VariantOverride>
    ) => {
      const lookup = buildExerciseLookup(programsRef.current);
      const currentSessions = sessionsRef.current;
      const modified: WorkoutSession[] = [];

      const updatedSessions = currentSessions.map((s) => {
        if (s.status !== 'in_progress') return s;
        const recalculated = recalculateDraftTargets(
          s,
          nextMaxes,
          nextRoundingStep,
          nextOverrides,
          lookup
        );
        if (recalculated !== s) {
          modified.push(recalculated);
        }
        return recalculated;
      });

      if (modified.length === 0) return;

      sessionsRef.current = updatedSessions;
      setSessions(updatedSessions);
      await Promise.all(modified.map((s) => saveSession(s)));
    },
    []
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const prev = settingsRef.current;
      const next = { ...prev, ...patch };
      settingsRef.current = next;
      setSettings(next);
      await saveSettings(next);

      if (patch.roundingStep !== undefined && patch.roundingStep !== prev.roundingStep) {
        await recalculateAllDrafts(maxesRef.current, next.roundingStep, next.variantOverrides);
      }
    },
    [recalculateAllDrafts]
  );

  const setVariantOverride = useCallback(
    async (key: string, override: VariantOverride | null) => {
      const prev = settingsRef.current;
      const nextOverrides = { ...prev.variantOverrides };
      if (!override || (!override.lift && !override.customMaxKg)) {
        delete nextOverrides[key];
      } else {
        nextOverrides[key] = override;
      }
      const next = { ...prev, variantOverrides: nextOverrides };
      settingsRef.current = next;
      setSettings(next);
      await saveSettings(next);
      await recalculateAllDrafts(maxesRef.current, next.roundingStep, nextOverrides);
    },
    [recalculateAllDrafts]
  );

  const selectActiveProgram = useCallback(
    async (programId: string) => {
      if (!programsRef.current.some((p) => p.id === programId)) return;
      const targetProg = programsRef.current.find((p) => p.id === programId);
      await updateSettings({ activeProgramId: programId });
      if (targetProg) {
        const matchingDraft = sessionsRef.current.find(
          (s) =>
            s.status === 'in_progress' &&
            s.programId === targetProg.id &&
            s.week === targetProg.activeWeek
        );
        setActiveDraftId(matchingDraft?.id ?? null);
      }
    },
    [updateSettings]
  );

  const addOrUpdateProgram = useCallback(
    async (program: WorkoutProgram) => {
      const isNew = !programsRef.current.some((p) => p.id === program.id);
      await saveProgram(program);
      const rest = programsRef.current.filter((p) => p.id !== program.id);
      const nextPrograms = [program, ...rest].sort((a, b) =>
        b.importedAt.localeCompare(a.importedAt)
      );
      programsRef.current = nextPrograms;
      setPrograms(nextPrograms);
      if (isNew || !settingsRef.current.activeProgramId) {
        await updateSettings({ activeProgramId: program.id });
      }
    },
    [updateSettings]
  );

  const setActiveWeek = useCallback(async (programId: string, week: number) => {
    const target = programsRef.current.find((p) => p.id === programId);
    if (!target) return;
    const updated = { ...target, activeWeek: Math.max(1, Math.min(target.totalWeeks, week)) };
    await saveProgram(updated);
    const nextPrograms = programsRef.current.map((p) => (p.id === programId ? updated : p));
    programsRef.current = nextPrograms;
    setPrograms(nextPrograms);
  }, []);

  const removeProgram = useCallback(
    async (id: string) => {
      await deleteProgram(id);
      const remaining = programsRef.current.filter((p) => p.id !== id);
      programsRef.current = remaining;
      setPrograms(remaining);
      if (settingsRef.current.activeProgramId === id) {
        await updateSettings({ activeProgramId: remaining[0]?.id });
      }
    },
    [updateSettings]
  );

  const buildExercisesForDay = useCallback(
    (program: WorkoutProgram, day: DayNumber, week: number, asOfDate?: string): LoggedExercise[] => {
      const dayExercises = program.exercises
        .filter((ex) => ex.day === day)
        .sort((a, b) => a.order - b.order);

      return dayExercises.map((ex) => {
        const pres = resolveExercisePresentation(ex, week);
        const resolved = resolveEffectiveMax(
          ex.name,
          ex.variant,
          ex.lift,
          maxesRef.current,
          settingsRef.current.variantOverrides,
          asOfDate
        );

        const prescriptions = pres.sets;
        const rawScheme = pres.displayScheme;
        const warnings = pres.warnings;

        const hasInlineTopSet = prescriptions.some((p) => !!p.rpe && !p.percent);
        const needsCarriedTopSet =
          !hasInlineTopSet && prescriptions.some((p) => p.percentRef === 'topset');

        const topSetInfo = needsCarriedTopSet
          ? findLastTopSetInScope(sessionsRef.current, {
              programId: program.id,
              name: pres.displayName,
              variant: pres.subtitle,
              currentWeek: week,
            }) ??
            findLastTopSetInScope(sessionsRef.current, {
              programId: program.id,
              name: ex.name,
              variant: ex.variant,
              currentWeek: week,
            })
          : undefined;

        const carriedTopSetKg = topSetInfo?.weightKg;
        const carriedTopSetSource = topSetInfo?.sourceLabel;

        const expandedSets: LoggedSet[] = [];
        for (const presc of prescriptions) {
          const items = expandSetPrescription(presc);
          for (const it of items) {
            let targetKg: number | undefined;
            if (it.percent !== undefined && it.percentRef === '1rm' && resolved.maxKg) {
              targetKg = calcWeightFromPercent(
                resolved.maxKg,
                it.percent,
                settingsRef.current.roundingStep
              );
            } else if (
              it.percent !== undefined &&
              it.percentRef === 'topset' &&
              carriedTopSetKg
            ) {
              targetKg = calcWeightFromPercent(
                carriedTopSetKg,
                it.percent,
                settingsRef.current.roundingStep
              );
            }

            expandedSets.push({
              id: createId('lset'),
              completed: false,
              repsLabel: it.repsLabel,
              percent: it.percent,
              targetKg,
              percentRef: it.percentRef,
              rpe: it.rpe,
              groupLabel: it.groupLabel,
              isTopSet: it.isTopSet,
            });
          }
        }

        if (expandedSets.length === 0) {
          expandedSets.push({
            id: createId('lset'),
            completed: false,
            repsLabel: '—',
          });
        }

        const explicitRestSec =
          ex.restSec ??
          extractRestSecondsFromText(pres.instruction) ??
          extractRestSecondsFromText(ex.notes);

        return {
          exerciseId: ex.id,
          name: pres.displayName,
          variant: pres.subtitle,
          lift: resolved.lift,
          rawScheme,
          indication: pres.instruction,
          notes: '',
          topSetKg: carriedTopSetKg,
          topSetSource: carriedTopSetSource,
          restSec: explicitRestSec,
          sets: expandedSets,
          snapshotMaxKg: resolved.maxKg,
          snapshotMaxSource: resolved.source,
          snapshotRoundingStep: settingsRef.current.roundingStep,
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      });
    },
    []
  );

  // Ogni combinazione scheda + settimana + giorno ha la propria bozza:
  // non sovrascrive mai una bozza esistente!
  const startOrSwitchSession = useCallback(
    async (day: DayNumber, weekOverride?: number): Promise<WorkoutSession> => {
      const targetProgram =
        programsRef.current.find((p) => p.id === settingsRef.current.activeProgramId) ??
        programsRef.current[0];
      const targetWeek = weekOverride ?? targetProgram?.activeWeek ?? 1;

      const existing = findDraftForSlot(sessionsRef.current, targetProgram?.id, targetWeek, day);
      if (existing) {
        setActiveDraftId(existing.id);
        return existing;
      }

      const today = todayISO();
      const exercises = targetProgram
        ? buildExercisesForDay(targetProgram, day, targetWeek, today)
        : [];

      const draft: WorkoutSession = {
        id: createId('ses'),
        date: today,
        day,
        week: targetWeek,
        programId: targetProgram?.id,
        programName: targetProgram?.name,
        startedAt: new Date().toISOString(),
        status: 'in_progress',
        exercises,
      };

      await saveSession(draft);
      const nextSessions = [draft, ...sessionsRef.current];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      setActiveDraftId(draft.id);
      return draft;
    },
    [buildExercisesForDay]
  );

  const clearActiveDraftSelection = useCallback(() => {
    setActiveDraftId(null);
  }, []);

  const updateDraft = useCallback(async (session: WorkoutSession) => {
    const exists = sessionsRef.current.some((s) => s.id === session.id);
    const nextSessions = exists
      ? sessionsRef.current.map((s) => (s.id === session.id ? session : s))
      : [session, ...sessionsRef.current];
    sessionsRef.current = nextSessions;
    setSessions(nextSessions);
    await saveSession(session);
  }, []);

  const completeSession = useCallback(
    async (session: WorkoutSession): Promise<CompleteSessionResult> => {
      const finished: WorkoutSession = {
        ...session,
        status: 'completed',
        completedAt: new Date().toISOString(),
      };
      await saveSession(finished);

      const nextSessions = sessionsRef.current
        .map((s) => (s.id === finished.id ? finished : s))
        .concat(sessionsRef.current.some((s) => s.id === finished.id) ? [] : [finished])
        .sort((a, b) => {
          if (a.date !== b.date) return b.date.localeCompare(a.date);
          return (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt);
        });

      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      setActiveDraftId((prev) => (prev === finished.id ? null : prev));
      await updateSettings({ lastCompletedDay: finished.day });

      // Avanzamento automatico della settimana quando i 4 giorni della settimana attiva sono conclusi
      const result: CompleteSessionResult = {};
      const currentActiveProgram =
        programsRef.current.find((p) => p.id === settingsRef.current.activeProgramId) ??
        programsRef.current[0];

      if (
        currentActiveProgram &&
        (!finished.programId || finished.programId === currentActiveProgram.id)
      ) {
        if (finished.week === currentActiveProgram.activeWeek) {
          const doneDays = new Set<DayNumber>();
          for (const s of nextSessions) {
            if (s.status !== 'completed') continue;
            if (s.programId && s.programId !== currentActiveProgram.id) continue;
            if (s.week === currentActiveProgram.activeWeek) {
              doneDays.add(s.day);
            }
          }
          if (doneDays.size >= 4) {
            if (currentActiveProgram.activeWeek < currentActiveProgram.totalWeeks) {
              const nextWeek = currentActiveProgram.activeWeek + 1;
              const updatedProg: WorkoutProgram = {
                ...currentActiveProgram,
                activeWeek: nextWeek,
              };
              await saveProgram(updatedProg);
              const nextPrograms = programsRef.current.map((p) =>
                p.id === currentActiveProgram.id ? updatedProg : p
              );
              programsRef.current = nextPrograms;
              setPrograms(nextPrograms);
              result.weekAdvancedTo = nextWeek;
            } else {
              result.programFinished = true;
            }
          }
        }
      }

      return result;
    },
    [updateSettings]
  );

  const markDayAsSkipped = useCallback(
    async (
      day: DayNumber,
      week: number,
      existingDraft?: WorkoutSession
    ): Promise<CompleteSessionResult> => {
      const targetProgram =
        programsRef.current.find((p) => p.id === settingsRef.current.activeProgramId) ??
        programsRef.current[0];

      const baseSession: WorkoutSession =
        existingDraft ??
        findDraftForSlot(sessionsRef.current, targetProgram?.id, week, day) ?? {
          id: createId('ses'),
          date: todayISO(),
          day,
          week,
          programId: targetProgram?.id,
          programName: targetProgram?.name,
          startedAt: new Date().toISOString(),
          status: 'in_progress',
          exercises: targetProgram
            ? buildExercisesForDay(targetProgram, day, week, todayISO())
            : [],
        };

      const skipped = markSessionAsSkippedWithNullWeights(baseSession);
      return completeSession(skipped);
    },
    [buildExercisesForDay, completeSession]
  );

  const discardDraft = useCallback(async (id: string) => {
    await deleteSession(id);
    const nextSessions = sessionsRef.current.filter((s) => s.id !== id);
    sessionsRef.current = nextSessions;
    setSessions(nextSessions);
    setActiveDraftId((prev) => (prev === id ? null : prev));
  }, []);

  const savePastSession = useCallback(async (session: WorkoutSession) => {
    await saveSession(session);
    const exists = sessionsRef.current.some((s) => s.id === session.id);
    const next = exists
      ? sessionsRef.current.map((s) => (s.id === session.id ? session : s))
      : [session, ...sessionsRef.current];
    next.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt);
    });
    sessionsRef.current = next;
    setSessions(next);
  }, []);

  const removeSession = useCallback(async (id: string) => {
    await deleteSession(id);
    const nextSessions = sessionsRef.current.filter((s) => s.id !== id);
    sessionsRef.current = nextSessions;
    setSessions(nextSessions);
    setActiveDraftId((prev) => (prev === id ? null : prev));
  }, []);

  const addMax = useCallback(
    async (lift: CoreLift, weight: number, date?: string, note?: string) => {
      const rec: MaxRecord = {
        id: createId('max'),
        lift,
        weight,
        date: date || todayISO(),
        note: note?.trim() || undefined,
      };
      await saveMaxRecord(rec);
      const next = [rec, ...maxesRef.current];
      next.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.id.localeCompare(a.id);
      });
      maxesRef.current = next;
      setMaxes(next);
      await recalculateAllDrafts(
        next,
        settingsRef.current.roundingStep,
        settingsRef.current.variantOverrides
      );
    },
    [recalculateAllDrafts]
  );

  const removeMax = useCallback(
    async (id: string) => {
      await deleteMaxRecord(id);
      const next = maxesRef.current.filter((m) => m.id !== id);
      maxesRef.current = next;
      setMaxes(next);
      await recalculateAllDrafts(
        next,
        settingsRef.current.roundingStep,
        settingsRef.current.variantOverrides
      );
    },
    [recalculateAllDrafts]
  );

  const getPreviousWeekLogForExercise = useCallback(
    (
      name: string,
      variant: string | undefined,
      day: DayNumber,
      currentWeek: number,
      excludeSessionId?: string
    ): PreviousExerciseLog | undefined => {
      const targetFull = normalizeVariantKey(name, variant);
      const targetBase = normalizeVariantKey(name);
      const completed = sessions.filter(
        (s) =>
          s.status === 'completed' &&
          !s.skipped &&
          s.id !== excludeSessionId &&
          s.day === day
      );

      const findIn = (predicate: (s: WorkoutSession) => boolean): PreviousExerciseLog | undefined => {
        for (const s of completed) {
          if (!predicate(s)) continue;
          const found =
            s.exercises.find((e) => normalizeVariantKey(e.name, e.variant) === targetFull) ??
            s.exercises.find((e) => normalizeVariantKey(e.name) === targetBase);
          if (!found) continue;

          const topSet = extractTopSetDetails(found);
          const summary = summarizeWeights(found);
          if (!summary && !found.notes.trim() && !topSet) continue;

          return {
            date: s.date,
            day: s.day,
            week: s.week,
            notes: found.notes.trim(),
            topSetKg: topSet?.weightKg,
            setWeights: found.sets.map((st) => (typeof st.actualKg === 'number' ? st.actualKg : undefined)),
            summary,
          };
        }
        return undefined;
      };

      if (currentWeek > 1) {
        const prevWeek = findIn((s) => s.week === currentWeek - 1);
        if (prevWeek) return prevWeek;
      }

      return findIn(() => true);
    },
    [sessions]
  );

  const getAllExerciseHistory = useCallback((): ExerciseHistoryGroup[] => {
    const groups = new Map<string, ExerciseHistoryGroup>();

    for (const s of sessions) {
      if (s.status !== 'completed' || s.skipped) continue;
      for (const ex of s.exercises) {
        const actuals = ex.sets
          .map((st) => st.actualKg)
          .filter((w): w is number => typeof w === 'number' && w > 0);
        const topSet = extractTopSetDetails(ex)?.weightKg;
        if (topSet && !actuals.includes(topSet)) {
          actuals.unshift(topSet);
        }
        if (actuals.length === 0 && !ex.notes.trim()) continue;

        const key = normalizeVariantKey(ex.name);
        const existing = groups.get(key);
        const entry: ExerciseHistoryEntry = {
          sessionId: s.id,
          date: s.date,
          day: s.day,
          week: s.week,
          rawScheme: ex.rawScheme,
          topSetKg: topSet,
          setWeights: actuals,
          notes: ex.notes.trim(),
        };

        const entryMax = actuals.length > 0 ? Math.max(...actuals) : undefined;
        const entryLatest = topSet ?? actuals[0];

        if (!existing) {
          groups.set(key, {
            key,
            name: ex.name,
            variant: ex.variant,
            latestKg: entryLatest,
            bestKg: entryMax,
            lastDate: s.date,
            entries: [entry],
          });
        } else {
          existing.entries.push(entry);
          if (entryMax !== undefined && (existing.bestKg === undefined || entryMax > existing.bestKg)) {
            existing.bestKg = entryMax;
          }
        }
      }
    }

    return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [sessions]);

  const exportJSON = useCallback(
    async (markBackupDate = true) => {
      const json = await exportBackupJSON();
      if (markBackupDate) {
        await updateSettings({ lastBackupAt: new Date().toISOString() });
      }
      return json;
    },
    [updateSettings]
  );

  const importJSON = useCallback(
    async (jsonText: string, mode: 'replace' | 'merge') => {
      const payload = parseBackupJSON(jsonText);
      await importBackupData(payload, mode);
      await refresh();
    },
    [refresh]
  );

  const resetAllData = useCallback(async () => {
    await clearAllData();
    programsRef.current = [];
    sessionsRef.current = [];
    maxesRef.current = [];
    settingsRef.current = DEFAULT_SETTINGS;
    setPrograms([]);
    setSessions([]);
    setMaxes([]);
    setActiveDraftId(null);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const value: AppDataContextValue = {
    ready,
    storagePersisted,
    programs,
    activeProgram,
    sessions,
    activeDraft,
    drafts,
    maxes,
    latestMaxes,
    settings,
    suggestedNextDay,
    getWeekProgress,
    getDraftForSlot,
    updateSettings,
    setVariantOverride,
    addOrUpdateProgram,
    selectActiveProgram,
    setActiveWeek,
    removeProgram,
    startOrSwitchSession,
    clearActiveDraftSelection,
    updateDraft,
    completeSession,
    markDayAsSkipped,
    discardDraft,
    savePastSession,
    removeSession,
    addMax,
    removeMax,
    getPreviousWeekLogForExercise,
    getAllExerciseHistory,
    buildExercisesForDay,
    exportJSON,
    importJSON,
    resetAllData,
  };

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
