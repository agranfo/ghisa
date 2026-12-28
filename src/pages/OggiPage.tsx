import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  FileSpreadsheet,
  History,
  Plus,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react';
import { RestTimerBar } from '../components/RestTimerBar';
import { useAppData } from '../context/AppDataContext';
import type { DayNumber, LoggedExercise, WorkoutSession } from '../types';
import { createId, formatDateIT, todayISO } from '../utils/dates';
import { shouldRemindBackup } from '../utils/backup';
import {
  type ActiveRestTimerState,
  formatRestTime,
  loadPersistedTimer,
  savePersistedTimer,
} from '../utils/restTimer';
import { isSameActiveSlot } from '../utils/sessions';
import {
  formatDayLabel,
  formatStoredSchemeForDisplay,
  resolveExercisePresentation,
} from '../parsers/schemeParser';
import {
  calcWeightFromPercent,
  formatKg,
  liftLabelIT,
  parseNumberInput,
} from '../utils/weights';

const DAY_NUMBERS: DayNumber[] = [1, 2, 3, 4];

function buildWeightInputMap(draft: WorkoutSession | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!draft) return map;
  for (const ex of draft.exercises) {
    for (const s of ex.sets) {
      if (typeof s.actualKg === 'number' && s.actualKg > 0) {
        map[s.id] = formatKg(s.actualKg);
      } else if (s.isTopSet && ex.topSetKg !== undefined && ex.topSetKg > 0) {
        map[s.id] = formatKg(ex.topSetKg);
      }
    }
  }
  return map;
}

function buildTopSetInputMap(draft: WorkoutSession | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!draft) return map;
  for (const ex of draft.exercises) {
    if (ex.topSetKg !== undefined && ex.topSetKg > 0) {
      map[ex.exerciseId] = formatKg(ex.topSetKg);
    }
  }
  return map;
}

export function OggiPage() {
  const {
    ready,
    programs,
    sessions,
    maxes,
    activeProgram,
    activeDraft,
    settings,
    suggestedNextDay,
    getWeekProgress,
    getDraftForSlot,
    setActiveWeek,
    startOrSwitchSession,
    updateDraft,
    completeSession,
    markDayAsSkipped,
    discardDraft,
    getPreviousWeekLogForExercise,
  } = useAppData();

  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [completedBanner, setCompletedBanner] = useState<string | null>(null);
  const [customExName, setCustomExName] = useState('');
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [dismissedBackupReminder, setDismissedBackupReminder] = useState(false);
  // Testo temporaneo degli input peso (così "102," si digita fluidamente prima di parsare)
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});
  const [topSetInputs, setTopSetInputs] = useState<Record<string, string>>({});
  const [restTimer, setRestTimer] = useState<ActiveRestTimerState | null>(() =>
    typeof window !== 'undefined' ? loadPersistedTimer() : null
  );

  const saveTimeoutRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<WorkoutSession | null>(null);
  const switchingRef = useRef(false);
  const [localDraft, setLocalDraft] = useState<WorkoutSession | undefined>(activeDraft);

  // Salva immediatamente eventuali modifiche in sospeso (usato su cambio giorno/settimana, unmount, background)
  const flushPendingSave = () => {
    if (saveTimeoutRef.current) {
      window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (pending) {
      pendingDraftRef.current = null;
      void updateDraft(pending);
    }
  };

  // Sincronizza quando cambia l'ID della bozza attiva (nuova bozza o apertura bozza diversa)
  useEffect(() => {
    if (pendingDraftRef.current && pendingDraftRef.current.id !== activeDraft?.id) {
      flushPendingSave();
    }
    setLocalDraft(activeDraft);
    setWeightInputs(buildWeightInputMap(activeDraft));
    setTopSetInputs(buildTopSetInputMap(activeDraft));
  }, [activeDraft?.id]);

  // Quando cambiano massimali / arrotondamento / override, aggiorna SOLO targetKg e snapshot senza toccare input o spunte
  useEffect(() => {
    if (!activeDraft || !localDraft || activeDraft.id !== localDraft.id) return;
    if (pendingDraftRef.current) return;
    setLocalDraft((prev) => {
      if (!prev || prev.id !== activeDraft.id) return prev;
      let changed = false;
      const exercises = prev.exercises.map((ex, i) => {
        const fresh = activeDraft.exercises[i];
        if (!fresh || fresh.exerciseId !== ex.exerciseId) return ex;
        const metaChanged =
          ex.snapshotMaxKg !== fresh.snapshotMaxKg ||
          ex.snapshotMaxSource !== fresh.snapshotMaxSource ||
          ex.snapshotRoundingStep !== fresh.snapshotRoundingStep;
        let setsChanged = false;
        const sets = ex.sets.map((s, j) => {
          const freshSet = fresh.sets[j];
          if (!freshSet || freshSet.id !== s.id) return s;
          if (s.targetKg !== freshSet.targetKg) {
            setsChanged = true;
            return { ...s, targetKg: freshSet.targetKg };
          }
          return s;
        });
        if (!metaChanged && !setsChanged) return ex;
        changed = true;
        return {
          ...ex,
          sets,
          snapshotMaxKg: fresh.snapshotMaxKg,
          snapshotMaxSource: fresh.snapshotMaxSource,
          snapshotRoundingStep: fresh.snapshotRoundingStep,
        };
      });
      return changed ? { ...prev, exercises } : prev;
    });
  }, [activeDraft?.exercises]);

  // Salvataggio immediato su uscita dalla pagina o app in background
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };
    const onPageHide = () => {
      flushPendingSave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      flushPendingSave();
    };
  }, []);

  const currentDay: DayNumber = localDraft?.day ?? suggestedNextDay;
  const currentWeek: number = localDraft?.week ?? activeProgram?.activeWeek ?? 1;
  const weekProgress = getWeekProgress(currentWeek);
  const hasData = programs.length > 0 || sessions.length > 0 || maxes.length > 0;
  const showBackupReminder =
    !dismissedBackupReminder && shouldRemindBackup(settings.lastBackupAt, hasData);

  const scheduleSave = (updated: WorkoutSession) => {
    setLocalDraft(updated);
    pendingDraftRef.current = updated;
    if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = window.setTimeout(() => {
      const toSave = pendingDraftRef.current;
      pendingDraftRef.current = null;
      saveTimeoutRef.current = null;
      if (toSave) {
        void updateDraft(toSave);
      }
    }, 150);
  };

  // Toccare il giorno già attivo non deve fare nulla; protegge anche da doppi tap rapidi su IndexedDB.
  const handleSelectDay = async (day: DayNumber) => {
    if (switchingRef.current) return;
    if (isSameActiveSlot(localDraft, activeProgram?.id, currentWeek, day)) {
      return;
    }
    switchingRef.current = true;
    try {
      flushPendingSave();
      const draft = await startOrSwitchSession(day, currentWeek);
      setLocalDraft(draft);
      setWeightInputs(buildWeightInputMap(draft));
      setTopSetInputs(buildTopSetInputMap(draft));
      setCompletedBanner(null);
      setConfirmComplete(false);
      setConfirmSkip(false);
    } finally {
      switchingRef.current = false;
    }
  };

  const handleChangeWeek = async (week: number) => {
    if (switchingRef.current || week === currentWeek) return;
    switchingRef.current = true;
    try {
      flushPendingSave();
      if (activeProgram) {
        await setActiveWeek(activeProgram.id, week);
      }
      if (localDraft) {
        const draft = await startOrSwitchSession(localDraft.day, week);
        setLocalDraft(draft);
        setWeightInputs(buildWeightInputMap(draft));
        setTopSetInputs(buildTopSetInputMap(draft));
      }
      setConfirmComplete(false);
      setConfirmSkip(false);
    } finally {
      switchingRef.current = false;
    }
  };

  const handleSkipAndMarkDone = async (day: DayNumber, week: number, draft?: WorkoutSession) => {
    if (switchingRef.current) return;
    switchingRef.current = true;
    try {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      pendingDraftRef.current = null;
      const outcome = await markDayAsSkipped(day, week, draft);
      setLocalDraft(undefined);
      setConfirmComplete(false);
      setConfirmSkip(false);
      setWeightInputs({});
      setTopSetInputs({});

      if (outcome.weekAdvancedTo) {
        setCompletedBanner(
          `Giorno ${day} segnato come fatto senza pesi (${formatDateIT(todayISO())}). Settimana completata: passaggio automatico alla settimana ${outcome.weekAdvancedTo}.`
        );
      } else if (outcome.programFinished) {
        setCompletedBanner(
          `Giorno ${day} segnato come fatto senza pesi (${formatDateIT(todayISO())}). Ultima settimana della scheda completata.`
        );
      } else {
        setCompletedBanner(
          `Giorno ${day} segnato come fatto senza pesi (${formatDateIT(todayISO())}).`
        );
      }
    } finally {
      switchingRef.current = false;
    }
  };

  const handleToggleSet = (exIdx: number, setIdx: number) => {
    if (!localDraft) return;
    const exercises = localDraft.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const sets = ex.sets.map((s, j) => {
        if (j !== setIdx) return s;
        return { ...s, completed: !s.completed };
      });
      return { ...ex, sets };
    });
    scheduleSave({ ...localDraft, exercises });
  };

  const handleSetWeightChange = (exIdx: number, setIdx: number, raw: string) => {
    if (!localDraft) return;
    const setObj = localDraft.exercises[exIdx]?.sets[setIdx];
    if (!setObj) return;

    setWeightInputs((prev) => ({ ...prev, [setObj.id]: raw }));
    const parsed = parseNumberInput(raw);
    const rounding = localDraft.exercises[exIdx].snapshotRoundingStep ?? settings.roundingStep;

    const exercises = localDraft.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const isEditingTopSet = Boolean(setObj.isTopSet || (setObj.rpe && !setObj.percent));
      const nextTopSetKg = isEditingTopSet ? parsed : ex.topSetKg;
      const nextTopSetSource = isEditingTopSet
        ? parsed
          ? `Inserito a mano: ${formatKg(parsed)} kg`
          : undefined
        : ex.topSetSource;

      if (isEditingTopSet) {
        setTopSetInputs((prev) => ({
          ...prev,
          [ex.exerciseId]: raw,
        }));
      }

      const sets = ex.sets.map((s, j) => {
        if (j === setIdx) {
          return { ...s, actualKg: parsed };
        }
        if (isEditingTopSet && s.percentRef === 'topset' && s.percent !== undefined) {
          return {
            ...s,
            targetKg: parsed ? calcWeightFromPercent(parsed, s.percent, rounding) : undefined,
          };
        }
        return s;
      });

      return { ...ex, topSetKg: nextTopSetKg, topSetSource: nextTopSetSource, sets };
    });

    scheduleSave({ ...localDraft, exercises });
  };

  // Inserimento o correzione manuale del peso top set di riferimento (es. settimana 2 senza top set inline)
  const handleManualTopSetChange = (exIdx: number, raw: string) => {
    if (!localDraft) return;
    const targetEx = localDraft.exercises[exIdx];
    if (!targetEx) return;

    setTopSetInputs((prev) => ({ ...prev, [targetEx.exerciseId]: raw }));
    const parsed = parseNumberInput(raw);
    const rounding = targetEx.snapshotRoundingStep ?? settings.roundingStep;

    const exercises = localDraft.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const sets = ex.sets.map((s) => {
        if (s.percentRef === 'topset' && s.percent !== undefined) {
          return {
            ...s,
            targetKg: parsed ? calcWeightFromPercent(parsed, s.percent, rounding) : undefined,
          };
        }
        return s;
      });
      return {
        ...ex,
        topSetKg: parsed,
        topSetSource: parsed ? `Inserito a mano: ${formatKg(parsed)} kg` : undefined,
        sets,
      };
    });

    scheduleSave({ ...localDraft, exercises });
  };

  const handleNotesChange = (exIdx: number, value: string) => {
    if (!localDraft) return;
    const exercises = localDraft.exercises.map((ex, i) =>
      i === exIdx ? { ...ex, notes: value } : ex
    );
    scheduleSave({ ...localDraft, exercises });
  };

  const handleStartRestTimer = (ex: LoggedExercise) => {
    const durationSec = ex.restSec ?? settings.defaultRestSec;
    const next: ActiveRestTimerState = {
      endAtMs: Date.now() + durationSec * 1000,
      durationSec,
      label: ex.name,
    };
    savePersistedTimer(next);
    setRestTimer(next);
  };

  const handleAddFreeExercise = async () => {
    const trimmed = customExName.trim();
    if (!trimmed) return;
    let base = localDraft;
    if (!base) {
      base = await startOrSwitchSession(currentDay, currentWeek);
    }
    const newEx: LoggedExercise = {
      exerciseId: createId('free'),
      name: trimmed,
      lift: 'none',
      rawScheme: 'Libero',
      notes: '',
      sets: [
        { id: createId('lset'), completed: false, repsLabel: '—' },
        { id: createId('lset'), completed: false, repsLabel: '—' },
        { id: createId('lset'), completed: false, repsLabel: '—' },
      ],
    };
    scheduleSave({ ...base, exercises: [...base.exercises, newEx] });
    setCustomExName('');
    setShowAddExercise(false);
  };

  const handleComplete = async () => {
    if (!localDraft) return;
    if (saveTimeoutRef.current) {
      window.clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    pendingDraftRef.current = null;
    const doneDay = localDraft.day;
    const outcome = await completeSession(localDraft);
    setLocalDraft(undefined);
    setConfirmComplete(false);
    setWeightInputs({});
    setTopSetInputs({});

    if (outcome.weekAdvancedTo) {
      setCompletedBanner(
        `Giorno ${doneDay} salvato (${formatDateIT(todayISO())}). Settimana completata: passaggio automatico alla settimana ${outcome.weekAdvancedTo}.`
      );
    } else if (outcome.programFinished) {
      setCompletedBanner(
        `Giorno ${doneDay} salvato (${formatDateIT(todayISO())}). Ultima settimana della scheda completata.`
      );
    } else {
      setCompletedBanner(
        `Seduta Giorno ${doneDay} salvata nel calendario (${formatDateIT(todayISO())}).`
      );
    }
  };

  const progress = useMemo(() => {
    if (!localDraft) return { done: 0, total: 0 };
    let done = 0;
    let total = 0;
    for (const ex of localDraft.exercises) {
      for (const s of ex.sets) {
        total++;
        if (s.completed) done++;
      }
    }
    return { done, total };
  }, [localDraft]);

  if (!ready) {
    return (
      <div className="py-16 text-center text-sm text-[var(--fg-muted)]">
        Caricamento archivio locale...
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${restTimer ? 'pb-20' : ''}`}>
      {/* Promemoria discreto backup dopo 14 giorni */}
      {showBackupReminder && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--fg-muted)]">
          <span>
            {settings.lastBackupAt
              ? `Ultimo backup il ${formatDateIT(settings.lastBackupAt.slice(0, 10))}. Esporta una copia da Impostazioni.`
              : 'Nessun backup esportato finora. Puoi salvarlo da Impostazioni.'}
          </span>
          <button
            type="button"
            onClick={() => setDismissedBackupReminder(true)}
            className="flex min-h-[30px] min-w-[30px] shrink-0 items-center justify-center rounded text-[var(--fg-subtle)] hover:text-[var(--fg)]"
            aria-label="Nascondi promemoria backup"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Banner completamento */}
      {completedBanner && (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--done)] bg-[var(--done-soft)] px-4 py-3 text-sm font-medium text-[var(--done)]">
          <Check className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{completedBanner}</span>
        </div>
      )}

      {/* Selettore giornata 1..4 con stato progresso settimana */}
      <section aria-label="Scelta giornata">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
            {activeProgram ? activeProgram.name : 'Allenamento libero'}
            {activeProgram && (
              <>
                {' · '}
                {weekProgress.count}/4 fatti nella sett. {currentWeek}
              </>
            )}
          </div>
          {activeProgram && activeProgram.totalWeeks > 1 && (
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--fg-muted)]">
              <span>Sett.</span>
              <select
                value={currentWeek}
                onChange={(e) => void handleChangeWeek(Number(e.target.value))}
                className="min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-semibold text-[var(--fg)] tabular-nums"
              >
                {Array.from({ length: activeProgram.totalWeeks }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>
                    {w} / {activeProgram.totalWeeks}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {DAY_NUMBERS.map((d) => {
            const isActive = isSameActiveSlot(localDraft, activeProgram?.id, currentWeek, d);
            const hasSavedDraft = !isActive && Boolean(getDraftForSlot(d, currentWeek));
            const isSuggested = suggestedNextDay === d && !isActive;
            const isDoneInWeek = weekProgress.completedDays.includes(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => void handleSelectDay(d)}
                className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border text-center transition-colors ${
                  isActive
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : isDoneInWeek
                      ? 'border-[var(--done)] bg-[var(--done-soft)] text-[var(--done)]'
                      : hasSavedDraft
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]'
                        : isSuggested
                          ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--fg)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                <span className="font-display text-xl font-bold leading-none tabular-nums">
                  G{d}
                </span>
                <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-medium leading-none">
                  {isActive ? (
                    'Attivo'
                  ) : hasSavedDraft ? (
                    'Bozza'
                  ) : isDoneInWeek ? (
                    <>
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      Fatto
                    </>
                  ) : isSuggested ? (
                    'Prossimo'
                  ) : (
                    `Giorno ${d}`
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Nessuna scheda importata */}
      {!activeProgram && !localDraft && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            Nessuna scheda caricata
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
            Importa il tuo file .docx o .pdf nella sezione Scheda per collegare automaticamente giornate, settimane e percentuali sui massimali.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link
              to="/scheda"
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Vai a Scheda e importa
            </Link>
            <button
              type="button"
              onClick={() => void handleSelectDay(suggestedNextDay)}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-sm font-semibold text-[var(--fg)]"
            >
              <Plus className="h-4 w-4" />
              Seduta libera
            </button>
          </div>
        </section>
      )}

      {/* Scheda caricata ma sessione non ancora avviata */}
      {activeProgram && !localDraft && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--fg)]">
                {formatDayLabel(activeProgram.dayLabels[suggestedNextDay] ?? '', suggestedNextDay)}
              </h1>
              <div className="mt-1 text-xs text-[var(--fg-muted)] tabular-nums">
                Settimana {activeProgram.activeWeek} di {activeProgram.totalWeeks}
                {' · '}
                {activeProgram.exercises.filter((e) => e.day === suggestedNextDay).length} esercizi
              </div>
            </div>
          </div>

          <ul className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {activeProgram.exercises
              .filter((e) => e.day === suggestedNextDay)
              .sort((a, b) => a.order - b.order)
              .map((ex) => {
                const pres = resolveExercisePresentation(ex, activeProgram.activeWeek);
                return (
                  <li key={ex.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--fg)] truncate">{pres.displayName}</div>
                      {(pres.subtitle || pres.instruction) && (
                        <div className="text-xs text-[var(--fg-muted)]">
                          {[pres.subtitle, pres.instruction].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <span className="font-mono-num shrink-0 text-right text-xs text-[var(--fg-muted)]">
                      {pres.displayScheme || '—'}
                    </span>
                  </li>
                );
              })}
          </ul>

          <button
            type="button"
            onClick={() => void handleSelectDay(suggestedNextDay)}
            className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-base font-semibold text-[var(--accent-fg)]"
          >
            <span>Inizia Giorno {suggestedNextDay}</span>
            <ChevronRight className="h-5 w-5" />
          </button>

          {!confirmSkip ? (
            <button
              type="button"
              onClick={() => setConfirmSkip(true)}
              className="mt-2.5 flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              Non l&apos;ho fatto · segna come fatto (pesi null)
            </button>
          ) : (
            <div className="mt-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3.5">
              <p className="text-xs leading-relaxed text-[var(--fg)]">
                Segnare <strong>Giorno {suggestedNextDay}</strong> come fatto nel calendario di oggi con tutti i pesi impostati a <code>null</code>? Non altera storico né grafici e conta per avanzare di settimana.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSkip(false)}
                  className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--fg)]"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleSkipAndMarkDone(suggestedNextDay, activeProgram.activeWeek)
                  }
                  className="min-h-[40px] rounded-lg bg-[var(--done)] text-xs font-semibold text-[var(--done-fg)]"
                >
                  Conferma
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Allenamento attivo */}
      {localDraft && (
        <div className="space-y-5">
          {/* Riepilogo seduta */}
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div>
              <h1 className="font-display text-3xl font-bold leading-none tracking-tight text-[var(--fg)]">
                {formatDayLabel(activeProgram?.dayLabels[localDraft.day] ?? '', localDraft.day)}
              </h1>
              <div className="mt-1.5 text-xs text-[var(--fg-muted)] tabular-nums">
                Settimana {localDraft.week}
                {activeProgram ? ` / ${activeProgram.totalWeeks}` : ''}
                {' · '}
                {progress.done}/{progress.total} serie completate
              </div>
            </div>
          </div>

          {/* Lista esercizi */}
          <div className="divide-y divide-[var(--border)]">
            {localDraft.exercises.map((ex, exIdx) => {
              const prevLog = getPreviousWeekLogForExercise(
                ex.name,
                ex.variant,
                localDraft.day,
                localDraft.week,
                localDraft.id
              );
              const doneInEx = ex.sets.filter((s) => s.completed).length;
              const isAccessoryOrRpe =
                ex.lift === 'none' || ex.sets.some((s) => Boolean(s.rpe));
              const hasInlineTopSet = ex.sets.some(
                (s) => Boolean(s.isTopSet || (s.rpe && s.percent === undefined))
              );
              const usesExternalTopSet =
                !hasInlineTopSet && ex.sets.some((s) => s.percentRef === 'topset');

              return (
                <article key={ex.exerciseId + '-' + exIdx} className="py-6 first:pt-2">
                  {/* Intestazione esercizio */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-2xl font-bold leading-tight tracking-tight text-[var(--fg)]">
                        {ex.name}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--fg-muted)]">
                        {ex.variant && ex.variant.toLowerCase() !== ex.name.toLowerCase() && (
                          <span className="font-medium text-[var(--fg)]">{ex.variant}</span>
                        )}
                        {ex.rawScheme && (
                          <>
                            {ex.variant && ex.variant.toLowerCase() !== ex.name.toLowerCase() && (
                              <span aria-hidden="true">·</span>
                            )}
                            <span className="font-mono-num">
                              {formatStoredSchemeForDisplay(ex.rawScheme)}
                            </span>
                          </>
                        )}
                        {ex.restSec !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Recupero {formatRestTime(ex.restSec)}
                            </span>
                          </>
                        )}
                        {ex.snapshotMaxKg ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              1RM {liftLabelIT(ex.snapshotMaxSource ?? ex.lift)}{' '}
                              {formatKg(ex.snapshotMaxKg)} kg
                            </span>
                          </>
                        ) : ex.lift !== 'none' &&
                          ex.sets.some((s) => s.percent !== undefined && s.percentRef === '1rm') ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <Link
                              to="/massimali"
                              className="font-medium text-[var(--accent)] underline"
                            >
                              Imposta 1RM {liftLabelIT(ex.lift)}
                            </Link>
                          </>
                        ) : null}
                      </div>

                      {/* Peso settimana precedente a parità di giorno */}
                      {prevLog &&
                        (prevLog.summary || prevLog.notes) &&
                        (isAccessoryOrRpe || prevLog.summary) && (
                          <div className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-[var(--fg-muted)]">
                            <History className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              <span className="font-medium text-[var(--fg)]">
                                Sett. {prevLog.week} (G{prevLog.day})
                              </span>
                              {prevLog.summary ? ` · ${prevLog.summary}` : ''}
                              {prevLog.notes ? ` · ${prevLog.notes}` : ''}
                            </span>
                          </div>
                        )}
                    </div>

                    <div className="font-display shrink-0 text-xl font-bold tabular-nums text-[var(--fg-muted)]">
                      <span
                        className={
                          doneInEx === ex.sets.length && ex.sets.length > 0
                            ? 'text-[var(--done)]'
                            : 'text-[var(--fg)]'
                        }
                      >
                        {doneInEx}
                      </span>
                      /{ex.sets.length}
                    </div>
                  </div>

                  {/* Indicazioni testuali dalla scheda */}
                  {ex.indication && (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">
                      {ex.indication}
                    </p>
                  )}

                  {/* Controllo Top Set di riferimento (con provenienza e modifica manuale) */}
                  {usesExternalTopSet && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--fg)]">
                          Top set di riferimento
                        </div>
                        <div className="text-[11px] text-[var(--fg-muted)]">
                          {ex.topSetSource ?? 'Nessun top set trovato in questa scheda'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={topSetInputs[ex.exerciseId] ?? ''}
                          placeholder="kg"
                          onChange={(e) => handleManualTopSetChange(exIdx, e.target.value)}
                          aria-label={`Peso top set di riferimento per ${ex.name} in kg`}
                          className="font-mono-num min-h-[40px] w-[76px] rounded-md border border-[var(--accent)] bg-[var(--bg)] px-2 text-right text-base font-semibold tabular-nums text-[var(--fg)] placeholder:text-[var(--fg-subtle)] sm:text-sm"
                        />
                        <span className="text-[11px] font-medium text-[var(--fg-muted)]">kg</span>
                      </div>
                    </div>
                  )}

                  {/* Eventuali veri avvisi/refusi */}
                  {ex.warnings && ex.warnings.length > 0 && (
                    <div className="mt-2.5 space-y-1 text-xs text-[var(--accent)]">
                      {ex.warnings.map((w, wi) => (
                        <div key={wi} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Righe serie spuntabili CON input peso inline a destra */}
                  <div className="mt-4 space-y-2">
                    {ex.sets.map((s, sIdx) => {
                      const prevSetKg = prevLog?.setWeights?.[sIdx];
                      const placeholder =
                        s.targetKg !== undefined
                          ? formatKg(s.targetKg)
                          : prevSetKg !== undefined
                            ? formatKg(prevSetKg)
                            : 'kg';

                      const inputVal = weightInputs[s.id] ?? '';
                      const isTopSetRow = Boolean(s.isTopSet || (s.rpe && !s.percent));

                      return (
                        <div
                          key={s.id}
                          className={`flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border px-2.5 transition-colors sm:px-3 ${
                            s.completed
                              ? 'border-[var(--done)] bg-[var(--done-soft)]'
                              : 'border-[var(--border)] bg-[var(--surface)]'
                          }`}
                        >
                          {/* Area sinistra cliccabile per spuntare la serie */}
                          <button
                            type="button"
                            onClick={() => handleToggleSet(exIdx, sIdx)}
                            className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 text-left sm:gap-3"
                            aria-pressed={s.completed}
                            aria-label={`Segna serie ${sIdx + 1} completata`}
                          >
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                s.completed
                                  ? 'border-[var(--done)] bg-[var(--done)] text-[var(--done-fg)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg)]'
                              }`}
                            >
                              {s.completed && <Check className="h-4 w-4" strokeWidth={3} />}
                            </span>
                            <span className="font-mono-num w-4 shrink-0 text-xs font-semibold text-[var(--fg-muted)] sm:w-5">
                              {sIdx + 1}
                            </span>
                            <span className="font-display whitespace-nowrap text-2xl font-bold leading-none text-[var(--fg)] tabular-nums">
                              {s.repsLabel}
                              <span className="ml-0.5 font-sans text-xs font-normal text-[var(--fg-muted)] sm:ml-1">
                                {s.repsLabel === '—' ? '' : 'rip'}
                              </span>
                            </span>
                            {s.rpe && (
                              <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--accent)]">
                                @{s.rpe}
                              </span>
                            )}
                          </button>

                          {/* Area destra: eventuale percentuale + input peso kg inline */}
                          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                            {s.percent !== undefined && (
                              <span className="font-mono-num flex flex-col items-end leading-tight text-[10px] font-medium text-[var(--fg-muted)] tabular-nums sm:flex-row sm:items-center sm:gap-1 sm:text-xs">
                                <span>{s.percent}%</span>
                                {s.targetKg !== undefined && (
                                  <span className="whitespace-nowrap">
                                    <span className="hidden sm:inline">· </span>
                                    {formatKg(s.targetKg)}
                                  </span>
                                )}
                              </span>
                            )}

                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={inputVal}
                                placeholder={placeholder}
                                onChange={(e) => handleSetWeightChange(exIdx, sIdx, e.target.value)}
                                aria-label={
                                  isTopSetRow
                                    ? `Peso top set ${ex.name} in kg`
                                    : `Peso serie ${sIdx + 1} ${ex.name} in kg`
                                }
                                className={`font-mono-num min-h-[42px] w-[66px] rounded-lg border px-2 text-right text-base font-semibold tabular-nums text-[var(--fg)] placeholder:text-[var(--fg-subtle)] sm:w-[74px] sm:text-sm ${
                                  isTopSetRow
                                    ? 'border-[var(--accent)] bg-[var(--bg)]'
                                    : 'border-[var(--border)] bg-[var(--bg)]'
                                }`}
                              />
                              <span className="text-[11px] font-medium text-[var(--fg-muted)]">
                                kg
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Note libere + pulsante timer recupero allineati con pulizia */}
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`notes-${ex.exerciseId}-${exIdx}`}
                        className="text-xs font-medium text-[var(--fg-muted)]"
                      >
                        Note
                      </label>
                      <button
                        type="button"
                        onClick={() => handleStartRestTimer(ex)}
                        className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] tabular-nums"
                      >
                        <Timer className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Recupero {formatRestTime(ex.restSec ?? settings.defaultRestSec)}</span>
                      </button>
                    </div>
                    <textarea
                      id={`notes-${ex.exerciseId}-${exIdx}`}
                      rows={2}
                      value={ex.notes}
                      onChange={(e) => handleNotesChange(exIdx, e.target.value)}
                      placeholder="Annota carichi extra o sensazioni (facoltativo)"
                      className="min-h-[52px] w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base leading-relaxed text-[var(--fg)] placeholder:text-[var(--fg-subtle)] sm:text-sm"
                    />
                  </div>
                </article>
              );
            })}
          </div>

          {/* Aggiungi esercizio libero */}
          {showAddExercise ? (
            <div className="flex gap-2">
              <input
                type="text"
                value={customExName}
                onChange={(e) => setCustomExName(e.target.value)}
                placeholder="Nome esercizio extra"
                className="min-h-[48px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-base text-[var(--fg)] sm:text-sm"
              />
              <button
                type="button"
                onClick={() => void handleAddFreeExercise()}
                className="min-h-[48px] rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]"
              >
                Aggiungi
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddExercise(true)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] text-sm font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              <Plus className="h-4 w-4" />
              Aggiungi esercizio alla seduta
            </button>
          )}

          {/* Pulsante principale Concludi allenamento */}
          <div className="space-y-3 pt-2">
            {!confirmComplete ? (
              <button
                type="button"
                onClick={() => setConfirmComplete(true)}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--done)] px-5 text-base font-semibold text-[var(--done-fg)]"
              >
                <Check className="h-5 w-5" strokeWidth={2.5} />
                Concludi allenamento
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--done)] bg-[var(--surface)] p-4">
                <p className="text-sm font-medium text-[var(--fg)]">
                  Salvare Giorno {localDraft.day} ({progress.done}/{progress.total} serie spuntate) nel calendario di oggi?
                </p>
                {activeProgram &&
                  localDraft.week === activeProgram.activeWeek &&
                  weekProgress.count === 3 &&
                  !weekProgress.completedDays.includes(localDraft.day) &&
                  activeProgram.activeWeek < activeProgram.totalWeeks && (
                    <p className="mt-1.5 text-xs font-medium text-[var(--done)]">
                      Completando questo giorno passerai automaticamente alla settimana {activeProgram.activeWeek + 1}.
                    </p>
                  )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmComplete(false)}
                    className="min-h-[48px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-medium text-[var(--fg)]"
                  >
                    Continua
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleComplete()}
                    className="min-h-[48px] rounded-lg bg-[var(--done)] text-sm font-semibold text-[var(--done-fg)]"
                  >
                    Conferma e salva
                  </button>
                </div>
              </div>
            )}

            {!confirmSkip ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmComplete(false);
                  setConfirmSkip(true);
                }}
                className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                Non svolto · segna come fatto (pesi null)
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-4">
                <p className="text-xs leading-relaxed text-[var(--fg)]">
                  Segnare <strong>Giorno {localDraft.day}</strong> come completato con tutti i pesi impostati a <code>null</code>? Non altera storico né grafici e conta per avanzare di settimana.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSkip(false)}
                    className="min-h-[42px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--fg)]"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSkipAndMarkDone(localDraft.day, localDraft.week, localDraft)
                    }
                    className="min-h-[42px] rounded-lg bg-[var(--done)] text-xs font-semibold text-[var(--done-fg)]"
                  >
                    Conferma
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (saveTimeoutRef.current) {
                  window.clearTimeout(saveTimeoutRef.current);
                  saveTimeoutRef.current = null;
                }
                pendingDraftRef.current = null;
                void discardDraft(localDraft.id);
                setLocalDraft(undefined);
                setConfirmComplete(false);
                setConfirmSkip(false);
                setWeightInputs({});
                setTopSetInputs({});
              }}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--warn)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Annulla seduta in corso
            </button>
          </div>
        </div>
      )}

      {/* Timer di recupero (persistente su orario di fine) */}
      {restTimer && <RestTimerBar timer={restTimer} onUpdate={setRestTimer} />}
    </div>
  );
}
