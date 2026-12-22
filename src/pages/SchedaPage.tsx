import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileUp,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { extractTablesFromFile } from '../parsers/fileParser';
import { buildImportPreview } from '../parsers/programBuilder';
import { formatDayLabel, parseSchemeText, resolveExercisePresentation } from '../parsers/schemeParser';
import type {
  DayNumber,
  ExercisePlan,
  LiftKey,
  ParsedImportPreview,
  WorkoutProgram,
} from '../types';
import { createId, formatDateIT } from '../utils/dates';
import { liftLabelIT } from '../utils/weights';

const DAY_LIST: DayNumber[] = [1, 2, 3, 4];

export function SchedaPage() {
  const {
    programs,
    activeProgram,
    addOrUpdateProgram,
    selectActiveProgram,
    setActiveWeek,
    removeProgram,
  } = useAppData();

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<DayNumber>(1);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDeleteProgramId, setConfirmDeleteProgramId] = useState<string | null>(null);
  // Permette di consultare qualsiasi scheda salvata (vecchia o attuale) senza sovrascrivere quella attiva in Oggi
  const [viewedProgramId, setViewedProgramId] = useState<string | undefined>(activeProgram?.id);
  const [viewedWeek, setViewedWeek] = useState<number>(activeProgram?.activeWeek ?? 1);

  useEffect(() => {
    if (!viewedProgramId && activeProgram) {
      setViewedProgramId(activeProgram.id);
      setViewedWeek(activeProgram.activeWeek);
    } else if (viewedProgramId && !programs.some((p) => p.id === viewedProgramId)) {
      setViewedProgramId(activeProgram?.id);
      setViewedWeek(activeProgram?.activeWeek ?? 1);
    }
  }, [programs, activeProgram, viewedProgramId]);

  const viewedProgram =
    programs.find((p) => p.id === viewedProgramId) ?? activeProgram;

  const isViewingActive = Boolean(viewedProgram && activeProgram && viewedProgram.id === activeProgram.id);

  const handleSelectProgramToView = (prog: WorkoutProgram) => {
    setViewedProgramId(prog.id);
    setViewedWeek(prog.activeWeek);
  };

  const handleActivateProgram = async (prog: WorkoutProgram) => {
    await selectActiveProgram(prog.id);
    setSavedNotice(`"${prog.name}" impostata come scheda attiva in Oggi.`);
  };

  const handleChangeViewedWeek = async (week: number) => {
    setViewedWeek(week);
    if (viewedProgram && isViewingActive) {
      await setActiveWeek(viewedProgram.id, week);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParsing(true);
    setParseError(null);
    setSavedNotice(null);
    try {
      const tables = await extractTablesFromFile(file);
      const built = buildImportPreview(tables, file.name);
      setEditingProgramId(null);
      setPreview(built);
      setSelectedDay(1);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Impossibile leggere il file selezionato.'
      );
    } finally {
      setParsing(false);
    }
  };

  const openEditExisting = (prog: WorkoutProgram) => {
    setEditingProgramId(prog.id);
    setPreview({
      sourceFileName: prog.sourceFileName,
      suggestedName: prog.name,
      totalWeeks: prog.totalWeeks,
      dayLabels: { ...prog.dayLabels },
      exercises: prog.exercises.map((e) => ({
        ...e,
        warnings: [...e.warnings],
        weekSchemes: e.weekSchemes ? { ...e.weekSchemes } : undefined,
      })),
      subtables: prog.subtables,
      globalWarnings: [],
      rawTablesCount: 0,
    });
    setSelectedDay(1);
  };

  const updatePreviewExercise = (exId: string, patch: Partial<ExercisePlan>) => {
    setPreview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((e) => (e.id === exId ? { ...e, ...patch } : e)),
      };
    });
  };

  const handleWeekRawEdit = (exId: string, week: number, newRaw: string) => {
    setPreview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((e) => {
          if (e.id !== exId) return e;
          const parsed = parseSchemeText(newRaw, { isWeeklySubtable: true });
          return {
            ...e,
            weekSchemes: {
              ...(e.weekSchemes ?? {}),
              [week]: {
                raw: newRaw,
                variantNote: parsed.variantNote,
                overrideExerciseName: parsed.overrideExerciseName,
                modifier: parsed.modifier,
                instruction: parsed.instruction,
                displayScheme: parsed.displayScheme,
                sets: parsed.sets,
                warnings: parsed.warnings,
              },
            },
          };
        }),
      };
    });
  };

  const handleAddExerciseInPreview = (day: DayNumber) => {
    setPreview((prev) => {
      if (!prev) return prev;
      const dayItems = prev.exercises.filter((e) => e.day === day);
      const nextEx: ExercisePlan = {
        id: createId('ex'),
        day,
        order: dayItems.length,
        name: 'Nuovo esercizio',
        isSchema: false,
        lift: 'none',
        baseSchemeRaw: '',
        warnings: ['Inserisci serie e ripetizioni.'],
      };
      return {
        ...prev,
        exercises: [...prev.exercises, nextEx],
      };
    });
  };

  const handleDeleteExerciseInPreview = (exId: string) => {
    setPreview((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.filter((e) => e.id !== exId),
      };
    });
  };

  const handleSavePreview = async () => {
    if (!preview) return;
    const normalizedExercises = DAY_LIST.flatMap((day) =>
      preview.exercises
        .filter((e) => e.day === day)
        .map((e, idx) => ({ ...e, order: idx }))
    );

    const existing = editingProgramId
      ? programs.find((p) => p.id === editingProgramId)
      : undefined;

    const program: WorkoutProgram = {
      id: existing?.id ?? createId('prog'),
      name: preview.suggestedName.trim() || 'Scheda allenamento',
      importedAt: existing?.importedAt ?? new Date().toISOString(),
      sourceFileName: preview.sourceFileName,
      totalWeeks: Math.max(1, preview.totalWeeks),
      activeWeek: existing?.activeWeek ?? 1,
      dayLabels: preview.dayLabels,
      exercises: normalizedExercises,
      subtables: preview.subtables,
    };

    await addOrUpdateProgram(program);
    setViewedProgramId(program.id);
    setViewedWeek(program.activeWeek);
    setPreview(null);
    setEditingProgramId(null);
    setSavedNotice(
      existing
        ? `Scheda "${program.name}" aggiornata.`
        : `Scheda "${program.name}" aggiunta all'archivio e impostata come attiva.`
    );
  };

  const totalPreviewWarnings = preview
    ? preview.globalWarnings.length +
      preview.exercises.reduce((acc, e) => acc + e.warnings.length, 0)
    : 0;

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--done)] bg-[var(--done-soft)] px-4 py-3 text-sm font-medium text-[var(--done)]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Upload .docx / .pdf */}
      {!preview && (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            {programs.length > 0 ? 'Importa nuova scheda' : 'Importa scheda (.docx / .pdf)'}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-muted)]">
            {programs.length > 0
              ? 'Le schede precedenti restano salvate nell\'archivio qui sotto: puoi consultarle o riattivarle in qualsiasi momento.'
              : 'Il file viene letto interamente sul dispositivo: tabella generale, sottotabelle varianti e settimane vengono collegate in automatico.'}
          </p>

          <label className="mt-4 flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--fg)] transition-colors hover:border-[var(--accent)]">
            <FileUp className="h-5 w-5 text-[var(--accent)]" />
            <span>{parsing ? 'Lettura del file in corso...' : 'Scegli file .docx o .pdf'}</span>
            <input
              type="file"
              accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              disabled={parsing}
              onChange={handleFileChange}
            />
          </label>

          {parseError && (
            <div className="mt-3 rounded-lg border border-[var(--warn)] bg-[var(--warn-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--warn)]">
              {parseError}
            </div>
          )}
        </section>
      )}

      {/* Anteprima modificabile prima del salvataggio */}
      {preview && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div>
              <h1 className="font-display text-3xl font-bold leading-none text-[var(--fg)]">
                Anteprima scheda
              </h1>
              <div className="mt-1 text-xs text-[var(--fg-muted)] tabular-nums">
                {preview.sourceFileName}
                {' · '}
                {preview.totalWeeks} {preview.totalWeeks === 1 ? 'settimana' : 'settimane'}
                {' · '}
                {preview.exercises.length} esercizi
                {totalPreviewWarnings > 0 && ` · ${totalPreviewWarnings} segnalazioni`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setEditingProgramId(null);
              }}
              className="flex min-h-[40px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              <X className="h-4 w-4" />
              Annulla
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="sm:col-span-2 text-xs font-medium text-[var(--fg-muted)]">
              Nome scheda
              <input
                type="text"
                value={preview.suggestedName}
                onChange={(e) => setPreview({ ...preview, suggestedName: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--fg)]"
              />
            </label>
            <label className="text-xs font-medium text-[var(--fg-muted)]">
              Totale settimane
              <input
                type="number"
                min={1}
                max={24}
                value={preview.totalWeeks}
                onChange={(e) =>
                  setPreview({ ...preview, totalWeeks: Math.max(1, Number(e.target.value) || 1) })
                }
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold tabular-nums text-[var(--fg)]"
              />
            </label>
          </div>

          {preview.globalWarnings.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3.5 text-xs text-[var(--fg)]">
              {preview.globalWarnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Tab giorni 1..4 */}
          <div className="grid grid-cols-4 gap-2">
            {DAY_LIST.map((d) => {
              const countWarn = preview.exercises
                .filter((e) => e.day === d)
                .reduce((acc, e) => acc + e.warnings.length, 0);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  className={`min-h-[48px] rounded-xl border px-2 text-center transition-colors ${
                    selectedDay === d
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]'
                  }`}
                >
                  <div className="font-display text-lg font-bold leading-none">G{d}</div>
                  {countWarn > 0 && (
                    <div className="mt-0.5 text-[10px] font-medium tabular-nums">
                      {countWarn} avvisi
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Lista esercizi modificabili del giorno */}
          <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4">
            {preview.exercises
              .filter((e) => e.day === selectedDay)
              .map((ex) => (
                <div key={ex.id} className="space-y-3 py-4">
                  <div className="flex items-start gap-2">
                    <div className="grid flex-1 gap-2 sm:grid-cols-2">
                      <label className="text-[11px] font-medium text-[var(--fg-muted)]">
                        Esercizio
                        <input
                          type="text"
                          value={ex.name}
                          onChange={(e) => updatePreviewExercise(ex.id, { name: e.target.value })}
                          className="mt-0.5 min-h-[40px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm font-semibold text-[var(--fg)]"
                        />
                      </label>
                      <label className="text-[11px] font-medium text-[var(--fg-muted)]">
                        Alzata 1RM di riferimento
                        <select
                          value={ex.lift}
                          onChange={(e) =>
                            updatePreviewExercise(ex.id, { lift: e.target.value as LiftKey })
                          }
                          className="mt-0.5 min-h-[40px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm text-[var(--fg)]"
                        >
                          <option value="none">Nessuna</option>
                          <option value="squat">Squat</option>
                          <option value="panca">Panca</option>
                          <option value="stacco">Stacco</option>
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteExerciseInPreview(ex.id)}
                      className="mt-4 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-[var(--fg-muted)] hover:text-[var(--warn)]"
                      aria-label="Elimina esercizio"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {!ex.isSchema ? (
                    <label className="block text-[11px] font-medium text-[var(--fg-muted)]">
                      Serie / Ripetizioni / Schema
                      <input
                        type="text"
                        value={ex.baseSchemeRaw}
                        onChange={(e) =>
                          updatePreviewExercise(ex.id, { baseSchemeRaw: e.target.value })
                        }
                        placeholder="es. 3X10 o 75% 4X4s"
                        className="font-mono-num mt-0.5 min-h-[40px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm text-[var(--fg)]"
                      />
                    </label>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[var(--fg-muted)]">
                        Schemi settimanali collegati automaticamente:
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {Array.from({ length: preview.totalWeeks }, (_, i) => i + 1).map((w) => {
                          const wData = ex.weekSchemes?.[w];
                          const reparsed = wData ? parseSchemeText(wData.raw, { isWeeklySubtable: true }) : undefined;
                          const summary = reparsed
                            ? [
                                reparsed.overrideExerciseName,
                                reparsed.modifier,
                                reparsed.displayScheme,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : '';
                          return (
                            <label key={w} className="block text-[11px] text-[var(--fg-muted)]">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="font-semibold text-[var(--fg)]">Sett. {w}</span>
                                {summary && (
                                  <span className="font-mono-num text-[10px] text-[var(--fg-subtle)] truncate">
                                    {summary}
                                  </span>
                                )}
                              </span>
                              <textarea
                                rows={2}
                                value={wData?.raw ?? ''}
                                onChange={(e) => handleWeekRawEdit(ex.id, w, e.target.value)}
                                placeholder="vuota"
                                className="font-mono-num mt-0.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
                              />
                              {wData && wData.warnings.length > 0 && (
                                <span className="mt-0.5 block text-[10px] text-[var(--accent)]">
                                  {wData.warnings[0]}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <label className="block text-[11px] font-medium text-[var(--fg-muted)]">
                    Note / indicazioni dalla scheda
                    <input
                      type="text"
                      value={ex.notes ?? ''}
                      onChange={(e) => updatePreviewExercise(ex.id, { notes: e.target.value })}
                      placeholder="opzionale"
                      className="mt-0.5 min-h-[38px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
                    />
                  </label>

                  {ex.warnings.length > 0 && (
                    <div className="space-y-1 text-xs text-[var(--accent)]">
                      {ex.warnings.map((w, wi) => (
                        <div key={wi} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            <div className="py-3">
              <button
                type="button"
                onClick={() => handleAddExerciseInPreview(selectedDay)}
                className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                <Plus className="h-4 w-4" />
                Aggiungi esercizio al Giorno {selectedDay}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSavePreview()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-base font-semibold text-[var(--accent-fg)]"
          >
            <Check className="h-5 w-5" strokeWidth={2.5} />
            Salva scheda
          </button>
        </section>
      )}

      {/* Archivio di tutte le schede salvate */}
      {!preview && programs.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            Le tue schede ({programs.length})
          </h2>

          <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4">
            {programs.map((prog) => {
              const isActive = activeProgram?.id === prog.id;
              const isViewed = viewedProgram?.id === prog.id;

              return (
                <div key={prog.id} className="flex items-center justify-between gap-3 py-3">
                  <button
                    type="button"
                    onClick={() => handleSelectProgramToView(prog)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          isViewed ? 'text-[var(--accent)]' : 'text-[var(--fg)]'
                        }`}
                      >
                        {prog.name}
                      </span>
                      {isActive && (
                        <span className="text-[11px] font-semibold text-[var(--done)]">
                          Attiva in Oggi
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--fg-muted)] tabular-nums">
                      Importata il {formatDateIT(prog.importedAt.slice(0, 10))}
                      {' · '}
                      Sett. {prog.activeWeek}/{prog.totalWeeks}
                    </div>
                  </button>

                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => void handleActivateProgram(prog)}
                      className="min-h-[36px] shrink-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
                    >
                      Usa in Oggi
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dettaglio della scheda selezionata (attuale o storica) */}
      {!preview && viewedProgram && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
            <div>
              <h2 className="font-display text-3xl font-bold leading-none text-[var(--fg)]">
                {viewedProgram.name}
              </h2>
              <div className="mt-1.5 text-xs text-[var(--fg-muted)] tabular-nums">
                {isViewingActive ? 'Scheda attiva in Oggi' : 'Consultazione archivio'}
                {' · '}
                {viewedProgram.totalWeeks} {viewedProgram.totalWeeks === 1 ? 'settimana' : 'settimane'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!isViewingActive && (
                <button
                  type="button"
                  onClick={() => void handleActivateProgram(viewedProgram)}
                  className="min-h-[40px] rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-fg)]"
                >
                  Usa in Oggi
                </button>
              )}
              <button
                type="button"
                onClick={() => openEditExisting(viewedProgram)}
                className="min-h-[40px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)]"
              >
                Modifica
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteProgramId(viewedProgram.id)}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--warn)]"
                aria-label="Elimina scheda"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {viewedProgram.totalWeeks > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--fg-muted)]">
                {isViewingActive ? 'Settimana attiva:' : 'Vedi settimana:'}
              </span>
              {Array.from({ length: viewedProgram.totalWeeks }, (_, i) => i + 1).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => void handleChangeViewedWeek(w)}
                  className={`min-h-[40px] min-w-[40px] rounded-lg border text-sm font-bold tabular-nums transition-colors ${
                    viewedWeek === w
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {DAY_LIST.map((d) => {
              const exs = viewedProgram.exercises
                .filter((e) => e.day === d)
                .sort((a, b) => a.order - b.order);
              return (
                <div
                  key={d}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <h3 className="font-display text-xl font-bold text-[var(--fg)]">
                    {formatDayLabel(viewedProgram.dayLabels[d] ?? '', d)}
                  </h3>
                  <ul className="mt-2 divide-y divide-[var(--border)]">
                    {exs.map((ex) => {
                      const pres = resolveExercisePresentation(ex, viewedWeek);
                      return (
                        <li key={ex.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--fg)]">{pres.displayName}</div>
                            <div className="text-[11px] text-[var(--fg-muted)]">
                              {[
                                pres.subtitle,
                                ex.lift !== 'none' &&
                                (ex.isSchema || pres.sets.some((s) => s.percent !== undefined))
                                  ? `1RM ${liftLabelIT(ex.lift)}`
                                  : 'Complementare',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                            {pres.instruction && (
                              <div className="mt-0.5 text-[11px] text-[var(--fg-subtle)]">
                                {pres.instruction}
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
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Conferma eliminazione scheda */}
      {confirmDeleteProgramId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h3 className="text-base font-semibold text-[var(--fg)]">Eliminare questa scheda?</h3>
            <p className="mt-2 text-sm text-[var(--fg-muted)]">
              Le altre schede salvate e le sedute già registrate nel calendario resteranno intatte.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProgramId(null)}
                className="min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-medium text-[var(--fg)]"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteProgramId;
                  setConfirmDeleteProgramId(null);
                  await removeProgram(id);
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
