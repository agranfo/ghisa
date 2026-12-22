import type { ExercisePlan, SetPrescription, WeekScheme } from '../types';
import { createId } from '../utils/dates';

export interface ParsedSchemeResult {
  sets: SetPrescription[];
  variantNote?: string;
  overrideExerciseName?: string;
  modifier?: string;
  instruction?: string;
  displayScheme: string;
  warnings: string[];
  raw: string;
}

/**
 * Normalizza gli spazi preservando le righe.
 */
export function cleanLines(raw: string): string[] {
  return raw
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Formatta un'etichetta giorno tipo "GIORNO UNO" in "Giorno Uno".
 */
export function formatDayLabel(raw: string, fallbackDay: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return `Giorno ${fallbackDay}`;
  if (cleaned === cleaned.toUpperCase()) {
    return cleaned
      .toLowerCase()
      .replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
  }
  return cleaned;
}

/**
 * Formatta un elenco di SetPrescription in notazione univoca e coerente:
 * SEMPRE "SERIE×RIP" (es. "3×5 · 85%", "4×4 · 70%", "1×5@8 + 3×5 · 85%", "2/4/6 · 65% + 2×2 · 80%").
 */
export function formatCanonicalScheme(sets: SetPrescription[], fallbackRaw = ''): string {
  if (!sets || sets.length === 0) {
    return fallbackRaw.replace(/\n/g, ' · ').trim();
  }

  return sets
    .map((s) => {
      if (s.ambiguous && s.warning === 'Formato da verificare') {
        return s.raw;
      }
      if (s.reps.includes(',')) {
        const list = s.reps
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean)
          .join('/');
        return s.percent !== undefined ? `${list} · ${s.percent}%` : list;
      }
      const base = s.rpe
        ? `${s.sets}×${s.reps}@${s.rpe}`
        : `${s.sets}×${s.reps}`;
      return s.percent !== undefined ? `${base} · ${s.percent}%` : base;
    })
    .join(' + ');
}

/**
 * Espande un singolo SetPrescription in righe spuntabili.
 * Es. 4×4 -> 4 righe "4", "3,7,5" -> 3 righe "3", "7", "5".
 */
export function expandSetPrescription(p: SetPrescription): {
  repsLabel: string;
  percent?: number;
  percentRef?: '1rm' | 'topset';
  rpe?: string;
  groupLabel?: string;
  isTopSet?: boolean;
}[] {
  const commaParts = p.reps
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (commaParts.length > 1) {
    return commaParts.map((rep) => ({
      repsLabel: rep,
      percent: p.percent,
      percentRef: p.percentRef,
      rpe: p.rpe,
      groupLabel: p.raw,
      isTopSet: !!p.rpe && !p.percent,
    }));
  }

  const count = Math.max(1, Math.min(20, p.sets || 1));
  return Array.from({ length: count }, () => ({
    repsLabel: p.reps || '?',
    percent: p.percent,
    percentRef: p.percentRef,
    rpe: p.rpe,
    groupLabel: count > 1 ? p.raw : undefined,
    isTopSet: !!p.rpe && !p.percent,
  }));
}

function isPureTextLine(line: string): boolean {
  if (/%/.test(line)) return false;
  if (/@\s*\d/.test(line)) return false;
  if (/\b\d+\s*[xX×]\s*\d+/.test(line)) return false;
  if (/^\d+(?:\s*,\s*\d+)+,?$/.test(line)) return false;
  return true;
}

const EXERCISE_KEYWORDS =
  /\b(squat|panca|bench|stacco|deadlift|pressa|military|rematore|pulley|affondo|good\s*morning|curl|push\s*down|kick\s*back|plank|lento|trazioni|dip)\b/i;

function classifyTextLine(line: string): 'instruction' | 'exercise' | 'modifier' {
  if (/\b(usa|peso\s+del|stesso\s+peso|mantieni|ripeti|settimana\s+scorsa|precedente|recupero|rest|pausa\s+\d|fermo\s+\d|rpe|buffer|riscaldamento|warmup|nota)\b/i.test(line)) {
    return 'instruction';
  }
  if (EXERCISE_KEYWORDS.test(line)) {
    return 'exercise';
  }
  return 'modifier';
}

/**
 * Analizza una stringa di schema allenante separando:
 * - eventuale sostituzione del nome esercizio (es. variante specifica nella settimana)
 * - eventuale modificatore breve (es. fermo, pausa, rialzo)
 * - eventuale istruzione testuale (es. riferimento a un carico precedente)
 * - prescrizioni numeriche normalizzate (SEMPRE in formato SERIE×RIP)
 *
 * Regola fondamentale per il coaching italiano:
 * - Con suffisso "s" / "sr" / "serie" sul secondo numero (es. "4X3s", "5X2s"):
 *   il primo numero sono le RIPETIZIONI, il secondo sono le SERIE!
 * - Senza suffisso "s" (es. "3X8", "5X5", "4X4X65%"):
 *   il primo numero sono le SERIE, il secondo sono le RIPETIZIONI!
 * - Con lista separata da virgola (es. "65% 2,4,6"):
 *   ogni numero è una serie singola con quelle ripetizioni.
 */
export function parseSchemeText(
  rawInput: string,
  options?: { isWeeklySubtable?: boolean }
): ParsedSchemeResult {
  const raw = rawInput.trim();
  if (!raw) {
    return {
      sets: [],
      displayScheme: '',
      warnings: ['Schema mancante o cella vuota.'],
      raw: '',
    };
  }

  const lines = cleanLines(raw);
  const warnings: string[] = [];
  const sets: SetPrescription[] = [];
  const instructions: string[] = [];
  const modifiers: string[] = [];
  let overrideExerciseName: string | undefined;

  let hasTopSetContext = /peso\s+del|top\s*set/i.test(raw);
  let explicitTopSetLineSeen = false;

  const tokens: { text: string; lineRaw: string }[] = [];

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (/usa\s+il\s+peso|stesso\s+peso/i.test(line)) {
      hasTopSetContext = true;
      let combined = line;
      // Se la riga termina con "del/dello/della/di/da" e la riga successiva è un riferimento tipo "6@7" o "3@8",
      // fa parte dell'istruzione e NON è una serie da eseguire!
      const nextLine = lines[li + 1];
      if (
        nextLine &&
        /\b(?:del|dello|della|dell'|di|da|dei|degli|delle)$/i.test(line.trim()) &&
        /^\d+\s*@\s*\d+(?:[.,]\d+)?(?:\s*\(\s*sett\.?\s*\d+\s*\))?$/i.test(nextLine.trim())
      ) {
        combined = `${line} ${nextLine}`;
        li += 1;
      }
      instructions.push(combined);
      continue;
    }

    if (isPureTextLine(line) && !/\d/.test(line)) {
      const kind = classifyTextLine(line);
      if (kind === 'exercise') {
        overrideExerciseName = overrideExerciseName
          ? `${overrideExerciseName} ${line}`
          : line;
      } else if (kind === 'instruction') {
        instructions.push(line);
      } else {
        modifiers.push(line);
      }
      continue;
    }

    if (line.includes('+')) {
      const plusParts = line
        .split('+')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const pp of plusParts) {
        tokens.push({ text: pp, lineRaw: line });
      }
      continue;
    }

    if (/^\d+\s*[xX×]\s*\d+(?:s|sr|serie)?\s*(?:,\s*\d+\s*[xX×]\s*\d+(?:s|sr|serie)?)+$/i.test(line)) {
      const commaBlocks = line
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const cb of commaBlocks) {
        tokens.push({ text: cb, lineRaw: line });
      }
      continue;
    }

    tokens.push({ text: line, lineRaw: line });
  }

  for (const tok of tokens) {
    const t = tok.text.trim();
    if (!t) continue;

    // 1) Top set RPE: es. "6@7", "3@8", "1@8", eventualmente con percentuale
    const rpeMatch = t.match(/^(\d+)\s*@\s*(\d+(?:[.,]\d+)?)(?:\s+(\d{1,3})\s*%)?$/i);
    if (rpeMatch) {
      explicitTopSetLineSeen = true;
      hasTopSetContext = true;
      const reps = rpeMatch[1];
      const rpe = rpeMatch[2].replace(',', '.');
      const pct = rpeMatch[3] ? Number(rpeMatch[3]) : undefined;
      sets.push({
        id: createId('set'),
        sets: 1,
        reps,
        rpe,
        percent: pct,
        percentRef: pct !== undefined ? '1rm' : undefined,
        raw: t,
      });
      continue;
    }

    // 2) Refuso tipo "4X2Xs 95%" o "95% 4X2Xs": con la "s" finale -> secondo numero = serie, primo = rip
    const typoMatch = t.match(
      /^(?:(\d{1,3})\s*%\s+)?(\d+)\s*[xX×]\s*(\d+)\s*[xX×]s(?:\s+(\d{1,3})\s*%)?$/i
    );
    if (typoMatch) {
      const pct = typoMatch[1] ? Number(typoMatch[1]) : typoMatch[4] ? Number(typoMatch[4]) : undefined;
      const reps = typoMatch[2];
      const sCount = Number(typoMatch[3]);
      const isBackoff = hasTopSetContext && pct !== undefined && (pct >= 85 || explicitTopSetLineSeen);
      sets.push({
        id: createId('set'),
        sets: sCount,
        reps,
        percent: pct,
        percentRef: pct !== undefined ? (isBackoff ? 'topset' : '1rm') : undefined,
        raw: t,
        ambiguous: true,
        warning: `Notazione "${t}" letta come ${sCount}×${reps}.`,
      });
      warnings.push(`Notazione "${t}" letta come ${sCount} serie × ${reps} rip.`);
      continue;
    }

    // 3) Pattern completo serie × rip × % : es. "4X4X65%"
    const sxrxpMatch = t.match(/^(\d+)\s*[xX×]\s*(\d+)\s*[xX×]\s*(\d{1,3})\s*%$/i);
    if (sxrxpMatch) {
      sets.push({
        id: createId('set'),
        sets: Number(sxrxpMatch[1]),
        reps: sxrxpMatch[2],
        percent: Number(sxrxpMatch[3]),
        percentRef: '1rm',
        raw: t,
      });
      continue;
    }

    // 4) Pattern "% A X B(s)":
    //    Con "s" (es. "75% 3X6s", "70% 4X4s", "100% 6X4s"): A = ripetizioni, B = serie!
    //    Senza "s" (es. "70% 5X5"): A = serie, B = ripetizioni!
    const pctFirstMatch = t.match(/^(\d{1,3})\s*%\s*(\d+)\s*[xX×]\s*(\d+)(s|sr|serie)?$/i);
    if (pctFirstMatch) {
      const pct = Number(pctFirstMatch[1]);
      const firstNum = Number(pctFirstMatch[2]);
      const secondNum = Number(pctFirstMatch[3]);
      const hasSerieSuffix = Boolean(pctFirstMatch[4]);
      const sCount = hasSerieSuffix ? secondNum : firstNum;
      const reps = hasSerieSuffix ? String(firstNum) : String(secondNum);
      const isBackoff = hasTopSetContext && (explicitTopSetLineSeen || /peso\s+del/i.test(raw) || pct === 100);
      sets.push({
        id: createId('set'),
        sets: sCount,
        reps,
        percent: pct,
        percentRef: isBackoff || (pct === 100 && options?.isWeeklySubtable) ? 'topset' : '1rm',
        raw: t,
      });
      continue;
    }

    // 5) Pattern "A X B(s) %":
    //    Con "s" (es. "6X2s 90%", "5X2s 100%", "3X3s 90%"): A = ripetizioni, B = serie!
    //    Senza "s" (es. "5X2 90%"): A = serie, B = ripetizioni!
    const setsFirstPctMatch = t.match(/^(\d+)\s*[xX×]\s*(\d+)(s|sr|serie)?\s+(\d{1,3})\s*%$/i);
    if (setsFirstPctMatch) {
      const firstNum = Number(setsFirstPctMatch[1]);
      const secondNum = Number(setsFirstPctMatch[2]);
      const hasSerieSuffix = Boolean(setsFirstPctMatch[3]);
      const sCount = hasSerieSuffix ? secondNum : firstNum;
      const reps = hasSerieSuffix ? String(firstNum) : String(secondNum);
      const pct = Number(setsFirstPctMatch[4]);
      const isBackoff = hasTopSetContext || explicitTopSetLineSeen || pct === 100;
      sets.push({
        id: createId('set'),
        sets: sCount,
        reps,
        percent: pct,
        percentRef: isBackoff ? 'topset' : '1rm',
        raw: t,
      });
      continue;
    }

    // 6) Pattern "% rip,rip,rip": es. "65% 2,4,6"
    const pctListMatch = t.match(/^(\d{1,3})\s*%\s*(\d+(?:\s*,\s*\d+)+)\s*,?$/);
    if (pctListMatch) {
      const pct = Number(pctListMatch[1]);
      const list = pctListMatch[2]
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean);
      sets.push({
        id: createId('set'),
        sets: list.length,
        reps: list.join(','),
        percent: pct,
        percentRef: '1rm',
        raw: t,
      });
      continue;
    }

    // 7) Pattern semplice "A X B(s)":
    //    Con "s" (es. "6X2s"): A = ripetizioni, B = serie!
    //    Senza "s" (es. "2X10", "6X6", "4X5"): A = serie, B = ripetizioni!
    const simpleMatch = t.match(/^(\d+)\s*[xX×]\s*(\d+)(s|sr|serie)?$/i);
    if (simpleMatch) {
      const firstNum = Number(simpleMatch[1]);
      const secondNum = Number(simpleMatch[2]);
      const hasSerieSuffix = Boolean(simpleMatch[3]);
      sets.push({
        id: createId('set'),
        sets: hasSerieSuffix ? secondNum : firstNum,
        reps: hasSerieSuffix ? String(firstNum) : String(secondNum),
        raw: t,
      });
      continue;
    }

    // 8) Formato non riconosciuto: preserva fedelmente senza inventare
    warnings.push(`Schema non riconosciuto: "${t}".`);
    sets.push({
      id: createId('set'),
      sets: 1,
      reps: t,
      raw: t,
      ambiguous: true,
      warning: 'Formato da verificare',
    });
  }

  const displayScheme = formatCanonicalScheme(sets, '');
  const variantNoteParts = [...modifiers, ...instructions];
  const variantNote = variantNoteParts.length > 0 ? variantNoteParts.join(' · ') : undefined;

  return {
    sets,
    variantNote,
    overrideExerciseName,
    modifier: modifiers.length > 0 ? modifiers.join(' · ') : undefined,
    instruction: instructions.length > 0 ? instructions.join(' · ') : undefined,
    displayScheme,
    warnings: Array.from(new Set(warnings)),
    raw,
  };
}

function normName(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface ExercisePresentation {
  displayName: string;
  subtitle?: string;
  instruction?: string;
  displayScheme: string;
  sets: SetPrescription[];
  warnings: string[];
}

/**
 * Sorgente unica di verità per mostrare nome effettivo, sottotitolo/variante,
 * istruzione e schema canonico (SERIE×RIP) di un esercizio in qualsiasi vista
 * (Oggi, Scheda, Calendario) — funzionando anche su schede già salvate in IndexedDB!
 */
export function resolveExercisePresentation(
  ex: ExercisePlan,
  week: number
): ExercisePresentation {
  if (!ex.isSchema) {
    const parsed = parseSchemeText(ex.baseSchemeRaw, { isWeeklySubtable: false });
    return {
      displayName: ex.name,
      subtitle:
        ex.variant && normName(ex.variant) !== normName(ex.name)
          ? ex.variant
          : undefined,
      instruction: ex.notes?.trim() || parsed.instruction || undefined,
      displayScheme: parsed.displayScheme || ex.baseSchemeRaw.replace(/\n/g, ' · '),
      sets: parsed.sets,
      warnings: Array.from(new Set([...ex.warnings, ...parsed.warnings])),
    };
  }

  const weekData: WeekScheme | undefined = ex.weekSchemes?.[week];
  if (!weekData) {
    return {
      displayName: ex.name,
      subtitle:
        ex.variant && normName(ex.variant) !== normName(ex.name)
          ? ex.variant
          : undefined,
      instruction: ex.notes?.trim() || undefined,
      displayScheme: '—',
      sets: [],
      warnings: Array.from(new Set([...ex.warnings, `Dati della settimana ${week} mancanti.`])),
    };
  }

  // Riparsa dinamicamente dal raw così anche le schede già salvate in IndexedDB ricevono tutte le correzioni!
  const parsed = parseSchemeText(weekData.raw, { isWeeklySubtable: true });

  // Sceglie il nome più specifico e pulito:
  // 1) Se la cella della settimana cambia esercizio vince quello!
  // 2) Altrimenti, se la sottotabella è più specifica del nome base, usa il nome della sottotabella!
  // 3) Altrimenti usa ex.name!
  let displayName = ex.name;
  let subtitle: string | undefined;

  if (parsed.overrideExerciseName) {
    displayName = parsed.overrideExerciseName;
    if (parsed.modifier) subtitle = parsed.modifier;
  } else if (
    ex.variant &&
    normName(ex.variant) !== normName(ex.name) &&
    normName(ex.variant).startsWith(normName(ex.name))
  ) {
    displayName = ex.variant;
    if (parsed.modifier) subtitle = parsed.modifier;
  } else {
    displayName = ex.name;
    const subParts: string[] = [];
    if (parsed.modifier) subParts.push(parsed.modifier);
    subtitle = subParts.length > 0 ? subParts.join(' · ') : undefined;
  }

  const instructionParts = [ex.notes?.trim(), parsed.instruction].filter(Boolean);

  return {
    displayName,
    subtitle,
    instruction: instructionParts.length > 0 ? instructionParts.join(' · ') : undefined,
    displayScheme: parsed.displayScheme || formatCanonicalScheme(parsed.sets, weekData.raw),
    sets: parsed.sets,
    warnings: Array.from(new Set([...ex.warnings, ...parsed.warnings])),
  };
}

/**
 * Formatta in modo pulito e canonico (SERIE×RIP) uno schema già salvato in una seduta
 * (es. vecchie sessioni nel calendario con "\n", "6X6X60%" o "6X2s 90%") senza alterare il record salvato.
 */
export function formatStoredSchemeForDisplay(rawScheme: string): string {
  const trimmed = rawScheme.trim();
  if (!trimmed) return '—';
  // Se è già pulito (contiene × o / canonico senza newline o "s" / "X...X%"), ritorna com'è
  if (
    !trimmed.includes('\n') &&
    !/\d\s*[xX]\s*\d/.test(trimmed) &&
    !/usa\s+il\s+peso/i.test(trimmed)
  ) {
    return trimmed;
  }
  const parsed = parseSchemeText(trimmed, { isWeeklySubtable: true });
  return parsed.displayScheme || trimmed.replace(/\n/g, ' · ');
}

