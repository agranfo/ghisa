import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import type { DayNumber, LoggedExercise, WorkoutSession } from '../types';
import {
  buildMonthGrid,
  createId,
  formatDateLongIT,
  getMonthNameIT,
  getWeekdaysShortIT,
  isSameMonth,
  isSameWeek,
  todayISO,
} from '../utils/dates';
import { formatStoredSchemeForDisplay } from '../parsers/schemeParser';
import { formatKg, formatPercentAndKg } from '../utils/weights';

export function CalendarioPage() {
  const { sessions, activeProgram, buildExercisesForDay, savePastSession, removeSession } =
    useAppData();

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());
  const [editingSession, setEditingSession] = useState<WorkoutSession | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReloadTemplate, setConfirmReloadTemplate] = useState(false);

  const completedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'completed'),
    [sessions]
  );

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, WorkoutSession[]>();
    for (const s of completedSessions) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [completedSessions]);

  const monthCount = useMemo(
    () => completedSessions.filter((s) => isSameMonth(s.date, viewYear, viewMonth)).length,
    [completedSessions, viewYear, viewMonth]
  );

  const weekCount = useMemo(
    () => completedSessions.filter((s) => isSameWeek(s.date, new Date())).length,
    [completedSessions]
  );

  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const selectedDaySessions = sessionsByDate.get(selectedDate) ?? [];

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const openAddSession = (dateIso: string) => {
    const day: DayNumber = 1;
    const week = activeProgram?.activeWeek ?? 1;
    const exercises: LoggedExercise[] = activeProgram
      ? buildExercisesForDay(activeProgram, day, week, dateIso)
      : [
          {
            exerciseId: createId('free'),
            name: 'Esercizio',
            lift: 'none',
            rawScheme: '',
            notes: '',
            sets: [{ id: createId('lset'), completed: true, repsLabel: '—' }],
          },
        ];

    setEditingSession({
      id: createId('ses'),
      date: dateIso,
      day,
      week,
      programId: activeProgram?.id,
      programName: activeProgram?.name,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      status: 'completed',
      exercises,
    });
  };

  const handleSaveEdited = async () => {
    if (!editingSession) return;
    await savePastSession({
      ...editingSession,
      status: 'completed',
      completedAt: editingSession.completedAt ?? new Date().toISOString(),
    });
    setSelectedDate(editingSession.date);
    setEditingSession(null);
  };

  const handleReloadTemplateInEditor = (newDay: DayNumber, newWeek: number, dateIso: string) => {
    if (!editingSession) return;
    if (!activeProgram) {
      setEditingSession({ ...editingSession, day: newDay, week: newWeek });
      setConfirmReloadTemplate(false);
      return;
    }
    setEditingSession({
      ...editingSession,
      day: newDay,
      week: newWeek,
      exercises: buildExercisesForDay(activeProgram, newDay, newWeek, dateIso),
    });
    setConfirmReloadTemplate(false);
  };

  return (
    <div className="space-y-6">
      {/* Riepilogo mese e settimana */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs font-medium text-[var(--fg-muted)]">
            {getMonthNameIT(viewMonth)} {viewYear}
          </div>
          <div className="mt-1 font-display text-4xl font-bold leading-none text-[var(--fg)] tabular-nums">
            {monthCount}
          </div>
          <div className="mt-1 text-xs text-[var(--fg-muted)]">
            {monthCount === 1 ? 'seduta nel mese' : 'sedute nel mese'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs font-medium text-[var(--fg-muted)]">
            Settimana corrente
          </div>
          <div className="mt-1 font-display text-4xl font-bold leading-none tabular-nums">
            <span className={weekCount >= 4 ? 'text-[var(--done)]' : 'text-[var(--fg)]'}>
              {weekCount}
            </span>
            <span className="text-[var(--fg-subtle)]"> / 4</span>
          </div>
          <div className="mt-1 text-xs text-[var(--fg-muted)]">
            sedute su 4 programmate
          </div>
        </div>
      </section>

      {/* Calendario mensile */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={goPrevMonth}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]"
            aria-label="Mese precedente"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            {getMonthNameIT(viewMonth)} {viewYear}
          </h2>

          <button
            type="button"
            onClick={goNextMonth}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--fg)]"
            aria-label="Mese successivo"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold text-[var(--fg-muted)]">
          {getWeekdaysShortIT().map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {grid.map((cell) => {
            const list = sessionsByDate.get(cell.iso) ?? [];
            const hasWorkout = list.length > 0;
            const isSelected = cell.iso === selectedDate;
            const isToday = cell.iso === todayISO();

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedDate(cell.iso)}
                className={`flex min-h-[50px] flex-col items-center justify-center rounded-lg border text-center transition-colors ${
                  hasWorkout
                    ? isSelected
                      ? 'border-[var(--fg)] bg-[var(--done)] text-[var(--done-fg)]'
                      : 'border-[var(--done)] bg-[var(--done)] text-[var(--done-fg)]'
                    : isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--fg)]'
                      : cell.inMonth
                        ? 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--border-strong)]'
                        : 'border-transparent bg-transparent text-[var(--fg-subtle)] opacity-50'
                }`}
                aria-label={`${cell.iso}${hasWorkout ? `, allenamento completato Giorno ${list.map((s) => s.day).join(', ')}` : ''}`}
              >
                <span
                  className={`font-display text-lg font-bold leading-none tabular-nums ${
                    isToday && !hasWorkout ? 'underline decoration-2 underline-offset-2' : ''
                  }`}
                >
                  {cell.day}
                </span>
                {hasWorkout && (
                  <span className="mt-0.5 flex items-center gap-0.5 text-[10px] font-bold leading-none tabular-nums">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    G{list[0].day}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Dettaglio giorno selezionato */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            {formatDateLongIT(selectedDate)}
          </h3>
          <button
            type="button"
            onClick={() => openAddSession(selectedDate)}
            className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--accent-fg)]"
          >
            <Plus className="h-4 w-4" />
            Aggiungi seduta
          </button>
        </div>

        {selectedDaySessions.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center text-sm text-[var(--fg-muted)]">
            Nessuna seduta registrata in questa data.
          </div>
        ) : (
          selectedDaySessions.map((ses) => (
            <article
              key={ses.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[var(--done)] text-[var(--done-fg)]">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                    <span className="font-display text-2xl font-bold leading-none text-[var(--fg)]">
                      Giorno {ses.day}
                    </span>
                    <span className="text-xs text-[var(--fg-muted)] tabular-nums">
                      · Sett. {ses.week}
                      {ses.skipped ? ' · Non svolto (pesi null)' : ''}
                    </span>
                  </div>
                  {ses.programName && (
                    <div className="mt-1 text-xs text-[var(--fg-muted)]">{ses.programName}</div>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReloadTemplate(false);
                      setEditingSession(ses);
                    }}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    aria-label="Modifica seduta"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(ses.id)}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--warn)]"
                    aria-label="Elimina seduta"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[var(--border)]">
                {ses.exercises.map((ex, i) => {
                  const doneSets = ex.sets.filter((s) => s.completed).length;
                  const actuals = ex.sets
                    .map((s) => s.actualKg)
                    .filter((w): w is number => typeof w === 'number' && w > 0);
                  const sampleTarget = ex.sets
                    .map((s) => formatPercentAndKg(s.percent, s.targetKg, s.percentRef))
                    .filter(Boolean);
                  const uniqueTargets = Array.from(new Set(sampleTarget));

                  return (
                    <div key={`${ex.exerciseId}-${i}`} className="py-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-sm font-semibold text-[var(--fg)]">
                          {ex.name}
                          {ex.variant && ex.variant.toLowerCase() !== ex.name.toLowerCase() && (
                            <span className="ml-1.5 text-xs font-normal text-[var(--fg-muted)]">
                              ({ex.variant})
                            </span>
                          )}
                        </div>
                        <span className="font-mono-num shrink-0 text-xs text-[var(--fg-muted)]">
                          {ses.skipped ? '—' : `${doneSets}/${ex.sets.length}`}
                        </span>
                      </div>

                      <div className="mt-0.5 text-xs text-[var(--fg-muted)] font-mono-num">
                        {formatStoredSchemeForDisplay(ex.rawScheme)}
                        {ses.skipped
                          ? ' · peso null'
                          : actuals.length > 0
                            ? ` · Pesi: ${actuals.map(formatKg).join(' / ')} kg`
                            : uniqueTargets.length > 0
                              ? ` · ${uniqueTargets.join(', ')}`
                              : ex.topSetKg
                                ? ` · Top set ${formatKg(ex.topSetKg)} kg`
                                : ''}
                      </div>

                      {ex.notes.trim() && (
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg)]">
                          {ex.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          ))
        )}
      </section>

      {/* Modale aggiunta/modifica seduta passata */}
      {editingSession && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setConfirmReloadTemplate(false);
            setEditingSession(null);
          }}
        >
          <div
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4">
              <h3 className="text-base font-semibold text-[var(--fg)]">
                Salva / modifica seduta
              </h3>
              <button
                type="button"
                onClick={() => {
                  setConfirmReloadTemplate(false);
                  setEditingSession(null);
                }}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[var(--fg-muted)]"
                aria-label="Chiudi"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-3 text-xs font-medium text-[var(--fg-muted)] sm:col-span-1">
                  Data
                  <input
                    type="date"
                    value={editingSession.date}
                    onChange={(e) =>
                      setEditingSession({ ...editingSession, date: e.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm text-[var(--fg)]"
                  />
                </label>

                <label className="col-span-2 text-xs font-medium text-[var(--fg-muted)] sm:col-span-1">
                  Giornata
                  <select
                    value={editingSession.day}
                    onChange={(e) =>
                      setEditingSession({
                        ...editingSession,
                        day: Number(e.target.value) as DayNumber,
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm text-[var(--fg)]"
                  >
                    <option value={1}>Giorno 1</option>
                    <option value={2}>Giorno 2</option>
                    <option value={3}>Giorno 3</option>
                    <option value={4}>Giorno 4</option>
                  </select>
                </label>

                <label className="col-span-1 text-xs font-medium text-[var(--fg-muted)]">
                  Sett.
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={editingSession.week}
                    onChange={(e) =>
                      setEditingSession({
                        ...editingSession,
                        week: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm tabular-nums text-[var(--fg)]"
                  />
                </label>
              </div>

              {activeProgram && !confirmReloadTemplate && (
                <button
                  type="button"
                  onClick={() => setConfirmReloadTemplate(true)}
                  className="min-h-[40px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs font-medium text-[var(--fg)]"
                >
                  Ricarica esercizi dalla scheda (Giorno {editingSession.day} · Sett. {editingSession.week})
                </button>
              )}

              {activeProgram && confirmReloadTemplate && (
                <div className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs">
                  <p className="font-medium text-[var(--fg)]">
                    Sostituire gli esercizi correnti con quelli del Giorno {editingSession.day}, Sett. {editingSession.week}? Eventuali pesi e note inseriti in questa modale andranno persi.
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReloadTemplate(false)}
                      className="min-h-[38px] rounded-md border border-[var(--border)] bg-[var(--surface)] font-medium text-[var(--fg)]"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleReloadTemplateInEditor(
                          editingSession.day,
                          editingSession.week,
                          editingSession.date
                        )
                      }
                      className="min-h-[38px] rounded-md bg-[var(--accent)] font-semibold text-[var(--accent-fg)]"
                    >
                      Conferma e ricarica
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {editingSession.exercises.map((ex, i) => (
                  <div
                    key={`${ex.exerciseId}-${i}`}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={ex.name}
                        onChange={(e) => {
                          const next = editingSession.exercises.map((item, idx) =>
                            idx === i ? { ...item, name: e.target.value } : item
                          );
                          setEditingSession({ ...editingSession, exercises: next });
                        }}
                        className="min-h-[38px] flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm font-semibold text-[var(--fg)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editingSession.exercises.filter((_, idx) => idx !== i);
                          setEditingSession({ ...editingSession, exercises: next });
                        }}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[var(--fg-muted)] hover:text-[var(--warn)]"
                        aria-label="Rimuovi esercizio"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={ex.notes}
                      placeholder="Pesi usati e note"
                      onChange={(e) => {
                        const next = editingSession.exercises.map((item, idx) =>
                          idx === i ? { ...item, notes: e.target.value } : item
                        );
                        setEditingSession({ ...editingSession, exercises: next });
                      }}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--fg)]"
                    />
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setEditingSession({
                      ...editingSession,
                      exercises: [
                        ...editingSession.exercises,
                        {
                          exerciseId: createId('free'),
                          name: '',
                          lift: 'none',
                          rawScheme: '',
                          notes: '',
                          sets: [{ id: createId('lset'), completed: true, repsLabel: '—' }],
                        },
                      ],
                    });
                  }}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] text-xs font-medium text-[var(--fg-muted)]"
                >
                  <Plus className="h-4 w-4" />
                  Aggiungi esercizio
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveEdited()}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--done)] text-sm font-semibold text-[var(--done-fg)]"
              >
                <Check className="h-4 w-4" strokeWidth={2.5} />
                Salva seduta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Conferma eliminazione */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-base font-semibold text-[var(--fg)]">Eliminare questa seduta?</h3>
            <p className="mt-2 text-sm text-[var(--fg-muted)]">
              L'azione rimuoverà definitivamente la giornata dal calendario.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-medium text-[var(--fg)]"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await removeSession(id);
                }}
                className="min-h-[44px] rounded-lg bg-[var(--warn)] text-sm font-semibold text-white"
              >
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
