import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Search, Trash2 } from 'lucide-react';
import { PerformanceChart } from '../components/PerformanceChart';
import { useAppData } from '../context/AppDataContext';
import type { CoreLift, LiftKey } from '../types';
import { buildExerciseChartPoints, buildMaxChartPoints } from '../utils/charts';
import { formatDateIT, todayISO } from '../utils/dates';
import {
  formatKg,
  liftLabelIT,
  normalizeVariantKey,
  parseNumberInput,
} from '../utils/weights';

const CORE_LIFTS: CoreLift[] = ['squat', 'panca', 'stacco'];

export function MassimaliPage() {
  const {
    maxes,
    latestMaxes,
    activeProgram,
    settings,
    addMax,
    removeMax,
    setVariantOverride,
    getAllExerciseHistory,
  } = useAppData();

  const [tab, setTab] = useState<'sbd' | 'esercizi'>('sbd');
  const [inputs, setInputs] = useState<Record<CoreLift, string>>({
    squat: '',
    panca: '',
    stacco: '',
  });
  const [dates, setDates] = useState<Record<CoreLift, string>>({
    squat: todayISO(),
    panca: todayISO(),
    stacco: todayISO(),
  });
  const [notes, setNotes] = useState<Record<CoreLift, string>>({
    squat: '',
    panca: '',
    stacco: '',
  });
  const [savedLift, setSavedLift] = useState<CoreLift | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | CoreLift>('all');
  const [chartLift, setChartLift] = useState<CoreLift>('squat');
  const [variantDraftKg, setVariantDraftKg] = useState<Record<string, string>>({});
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [expandedExKey, setExpandedExKey] = useState<string | null>(null);

  const handleSaveMax = async (lift: CoreLift) => {
    const val = parseNumberInput(inputs[lift]);
    if (!val) return;
    await addMax(lift, val, dates[lift] || todayISO(), notes[lift]);
    setInputs((prev) => ({ ...prev, [lift]: '' }));
    setNotes((prev) => ({ ...prev, [lift]: '' }));
    setSavedLift(lift);
    window.setTimeout(() => setSavedLift(null), 2000);
  };

  const variants = useMemo(() => {
    if (!activeProgram) return [];
    const seen = new Map<
      string,
      { key: string; name: string; variant?: string; defaultLift: LiftKey }
    >();
    for (const ex of activeProgram.exercises) {
      if (!ex.isSchema && ex.lift === 'none') continue;
      const key = normalizeVariantKey(ex.name, ex.variant);
      if (!seen.has(key)) {
        const nameLower = ex.name.toLowerCase();
        const variantLower = ex.variant?.toLowerCase() ?? '';
        const prefersVariant =
          Boolean(ex.variant) &&
          variantLower !== nameLower &&
          variantLower.startsWith(nameLower);
        seen.set(key, {
          key,
          name: prefersVariant ? ex.variant! : ex.name,
          variant: prefersVariant ? undefined : ex.variant,
          defaultLift: ex.lift,
        });
      }
    }
    return Array.from(seen.values());
  }, [activeProgram]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return maxes;
    return maxes.filter((m) => m.lift === historyFilter);
  }, [maxes, historyFilter]);

  const chartPoints = useMemo(
    () => buildMaxChartPoints(maxes, chartLift),
    [maxes, chartLift]
  );

  const allExercisesHistory = useMemo(() => {
    const list = getAllExerciseHistory();
    const q = exerciseSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((g) => g.name.toLowerCase().includes(q));
  }, [getAllExerciseHistory, exerciseSearch]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--fg)]">
            {tab === 'sbd' ? 'Massimali SBD (1RM)' : 'Storico esercizi'}
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            {tab === 'sbd'
              ? `Percentuali arrotondate a ${formatKg(settings.roundingStep)} kg. Gli allenamenti salvati non cambiano quando aggiorni un massimale.`
              : 'Tutti i pesi registrati nelle sedute completate, esercizio per esercizio.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            onClick={() => setTab('sbd')}
            className={`min-h-[38px] rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'sbd'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            Massimali SBD
          </button>
          <button
            type="button"
            onClick={() => setTab('esercizi')}
            className={`min-h-[38px] rounded-md px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === 'esercizi'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            Storico esercizi
          </button>
        </div>
      </div>

      {tab === 'sbd' ? (
        <>
          {/* 3 card SBD */}
          <section className="grid gap-3 sm:grid-cols-3">
            {CORE_LIFTS.map((lift) => {
              const latest = latestMaxes[lift];
              return (
                <div
                  key={lift}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold text-[var(--fg)]">{liftLabelIT(lift)}</h2>
                    {latest && (
                      <span className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                        {formatDateIT(latest.date)}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 font-display text-5xl font-bold leading-none text-[var(--fg)] tabular-nums">
                    {latest ? formatKg(latest.weight) : '—'}
                    <span className="ml-1 font-sans text-sm font-medium text-[var(--fg-muted)]">
                      kg
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={inputs[lift]}
                        onChange={(e) => setInputs((p) => ({ ...p, [lift]: e.target.value }))}
                        placeholder="Nuovo kg"
                        className="font-mono-num min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-sm font-semibold text-[var(--fg)]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveMax(lift)}
                        className="flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--accent-fg)]"
                      >
                        {savedLift === lift ? <Check className="h-4 w-4" /> : 'Salva'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={dates[lift]}
                        onChange={(e) => setDates((p) => ({ ...p, [lift]: e.target.value }))}
                        className="min-h-[38px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--fg)]"
                      />
                      <input
                        type="text"
                        value={notes[lift]}
                        onChange={(e) => setNotes((p) => ({ ...p, [lift]: e.target.value }))}
                        placeholder="Nota (opz.)"
                        className="min-h-[38px] w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--fg)]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Grafico andamento reale SBD */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
                Andamento
              </h2>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
                {CORE_LIFTS.map((lift) => (
                  <button
                    key={lift}
                    type="button"
                    onClick={() => setChartLift(lift)}
                    className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                      chartLift === lift
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {liftLabelIT(lift)}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <PerformanceChart
                points={chartPoints}
                ariaLabel={`Andamento massimale ${liftLabelIT(chartLift)}`}
                emptyText={`Inserisci almeno 2 massimali di ${liftLabelIT(chartLift)} per vedere l'andamento.`}
              />
            </div>
          </section>

          {/* Eccezioni per singola variante */}
          {variants.length > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
                  Massimale per variante
                </h2>
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                  Di default ogni variante usa il massimale dell'alzata principale. Puoi cambiarlo o inserire un valore dedicato in kg.
                </p>
              </div>

              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4">
                {variants.map((v) => {
                  const ov = settings.variantOverrides[v.key];
                  const currentLift = ov?.lift ?? v.defaultLift;
                  const customVal =
                    variantDraftKg[v.key] ??
                    (ov?.customMaxKg ? formatKg(ov.customMaxKg) : '');

                  return (
                    <div key={v.key} className="space-y-2 py-3.5 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:space-y-0">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--fg)]">{v.name}</div>
                        {v.variant && v.variant.toLowerCase() !== v.name.toLowerCase() && (
                          <div className="text-xs text-[var(--fg-muted)]">{v.variant}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={currentLift}
                          onChange={(e) => {
                            const lift = e.target.value as LiftKey;
                            void setVariantOverride(v.key, {
                              ...ov,
                              lift,
                            });
                          }}
                          className="min-h-[40px] rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
                        >
                          <option value="squat">1RM Squat</option>
                          <option value="panca">1RM Panca</option>
                          <option value="stacco">1RM Stacco</option>
                          <option value="none">Nessuno</option>
                        </select>

                        <input
                          type="text"
                          inputMode="decimal"
                          value={customVal}
                          onChange={(e) =>
                            setVariantDraftKg((p) => ({ ...p, [v.key]: e.target.value }))
                          }
                          onBlur={() => {
                            const parsed = parseNumberInput(variantDraftKg[v.key] ?? '');
                            if (parsed) {
                              void setVariantOverride(v.key, {
                                ...ov,
                                lift: currentLift,
                                customMaxKg: parsed,
                              });
                            } else if ((variantDraftKg[v.key] ?? '') === '' && ov?.customMaxKg) {
                              void setVariantOverride(v.key, { lift: currentLift });
                            }
                          }}
                          placeholder="kg pers."
                          className="font-mono-num min-h-[40px] w-24 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--fg)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Storico massimali SBD */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
                Storico SBD
              </h2>

              <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1">
                {(['all', ...CORE_LIFTS] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors ${
                      historyFilter === f
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {f === 'all' ? 'Tutti' : liftLabelIT(f)}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center text-sm text-[var(--fg-muted)]">
                Nessun massimale registrato. Inserisci i valori di Squat, Panca e Stacco qui sopra.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4">
                {filteredHistory.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-[var(--fg)]">
                          {liftLabelIT(m.lift)}
                        </span>
                        <span className="text-xs text-[var(--fg-muted)] tabular-nums">
                          {formatDateIT(m.date)}
                        </span>
                      </div>
                      {m.note && (
                        <div className="mt-0.5 text-xs text-[var(--fg-muted)]">{m.note}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-display text-2xl font-bold tabular-nums text-[var(--fg)]">
                        {formatKg(m.weight)} <span className="font-sans text-xs font-normal text-[var(--fg-muted)]">kg</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void removeMax(m.id)}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[var(--fg-muted)] hover:text-[var(--warn)]"
                        aria-label="Elimina massimale"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
            <input
              type="text"
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Cerca esercizio (es. Pressa, Rematore, Curl...)"
              className="min-h-[46px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-4 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)]"
            />
          </div>

          {allExercisesHistory.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-8 text-center text-sm text-[var(--fg-muted)]">
              Nessun peso registrato finora. Quando concludi un allenamento inserendo i kg nelle serie, lo storico completo comparirà qui.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4">
              {allExercisesHistory.map((group) => {
                const isOpen = expandedExKey === group.key;
                return (
                  <div key={group.key} className="py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedExKey(isOpen ? null : group.key)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--fg)] truncate">
                          {group.name}
                        </div>
                        <div className="text-xs text-[var(--fg-muted)] tabular-nums">
                          Ultimo: {formatDateIT(group.lastDate)}
                          {' · '}
                          {group.entries.length} {group.entries.length === 1 ? 'seduta' : 'sedute'}
                          {group.bestKg !== undefined ? ` · Max ${formatKg(group.bestKg)} kg` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {group.latestKg !== undefined && (
                          <span className="font-display text-2xl font-bold tabular-nums text-[var(--fg)]">
                            {formatKg(group.latestKg)}
                            <span className="ml-0.5 font-sans text-xs font-normal text-[var(--fg-muted)]">
                              kg
                            </span>
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-[var(--fg-muted)]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[var(--fg-muted)]" />
                        )}
                      </div>
                    </button>

                    {isOpen && (() => {
                      const exPoints = buildExerciseChartPoints(group.entries);
                      return (
                        <div className="mt-2 space-y-3 border-t border-[var(--border)] pt-3">
                          {exPoints.length >= 2 && (
                            <PerformanceChart
                              points={exPoints}
                              height={124}
                              ariaLabel={`Andamento carichi ${group.name}`}
                            />
                          )}
                          <div className="space-y-2">
                            {group.entries.map((entry) => (
                              <div
                                key={`${entry.sessionId}-${entry.date}`}
                                className="flex items-start justify-between gap-3 py-1 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-[var(--fg)] tabular-nums">
                                    {formatDateIT(entry.date)} · G{entry.day} · Sett. {entry.week}
                                  </div>
                                  {entry.notes && (
                                    <div className="mt-0.5 text-[var(--fg-muted)]">{entry.notes}</div>
                                  )}
                                </div>
                                <div className="font-mono-num shrink-0 text-right font-semibold text-[var(--fg)]">
                                  {entry.setWeights.length > 0
                                    ? `${entry.setWeights.map(formatKg).join(' / ')} kg`
                                    : '—'}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
