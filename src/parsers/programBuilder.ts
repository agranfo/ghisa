import type {
  DayNumber,
  ExercisePlan,
  ParsedImportPreview,
  RawTableData,
  SubtableColumn,
  WeekScheme,
} from '../types';
import { createId } from '../utils/dates';
import { detectLiftFromName } from '../utils/weights';
import { cleanLines, formatDayLabel, parseSchemeText } from './schemeParser';

function norm(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isGeneralDayTable(table: RawTableData): boolean {
  if (table.rows.length < 2) return false;
  const headerText = table.rows[0].map((c) => norm(c.text)).join(' ');
  const dayHits = ['giorno uno', 'giorno due', 'giorno tre', 'giorno quattro', 'giorno 1', 'giorno 2', 'giorno 3', 'giorno 4', 'day 1', 'day 2', 'day 3', 'day 4'].filter((k) =>
    headerText.includes(k)
  ).length;
  return dayHits >= 2 || (table.rows[0].length === 4 && table.rows.slice(1).some((r) => r.some((c) => /schema/i.test(c.text))));
}

function isSubtable(table: RawTableData): boolean {
  if (table.rows.length < 2) return false;
  const firstCell = norm(table.rows[0][0]?.text ?? '');
  if (firstCell.includes('settimana') || firstCell === 'sett' || firstCell === 'week') return true;
  // Oppure la prima colonna contiene numeri progressivi 1, 2, 3...
  const numRows = table.rows
    .slice(1)
    .filter((r) => /^\d{1,2}$/.test((r[0]?.text ?? '').trim())).length;
  return numRows >= 2;
}

function splitExerciseNameAndScheme(cellText: string): {
  name: string;
  baseSchemeRaw: string;
  isSchema: boolean;
  warnings: string[];
} {
  const lines = cleanLines(cellText);
  if (lines.length === 0) {
    return { name: '', baseSchemeRaw: '', isSchema: false, warnings: [] };
  }

  // Riconosce "SCHEMA" ovunque nella cella
  const schemaIdx = lines.findIndex((l) => /^schema$/i.test(l));
  if (schemaIdx !== -1) {
    const nameLines = lines.slice(0, schemaIdx);
    const extraLines = lines.slice(schemaIdx + 1);
    return {
      name: nameLines.join(' ').trim() || lines[0],
      baseSchemeRaw: extraLines.length > 0 ? `SCHEMA · ${extraLines.join(' ')}` : 'SCHEMA',
      isSchema: true,
      warnings: [],
    };
  }

  // Cerca righe finali che sembrano serie×ripetizioni (es. "2X10", "2X10, 2X20", "4X5")
  let schemeStart = lines.length;
  for (let i = lines.length - 1; i >= 1; i--) {
    const l = lines[i];
    if (
      /^\d+\s*[xX×]\s*\d+/.test(l) ||
      /^\d{1,3}\s*%/.test(l) ||
      /^\d+\s*@\s*\d+/.test(l) ||
      /^schema\b/i.test(l)
    ) {
      schemeStart = i;
    } else {
      break;
    }
  }

  if (schemeStart < lines.length) {
    return {
      name: lines.slice(0, schemeStart).join(' ').trim(),
      baseSchemeRaw: lines.slice(schemeStart).join('\n').trim(),
      isSchema: false,
      warnings: [],
    };
  }

  // Se la cella contiene solo una riga con "NOME 2X10"
  const inlineMatch = cellText.match(/^(.+?)\s+(\d+\s*[xX×]\s*\d+.*)$/s);
  if (inlineMatch) {
    return {
      name: inlineMatch[1].replace(/\s+/g, ' ').trim(),
      baseSchemeRaw: inlineMatch[2].replace(/\s+/g, ' ').trim(),
      isSchema: false,
      warnings: [],
    };
  }

  return {
    name: lines.join(' ').trim(),
    baseSchemeRaw: '',
    isSchema: false,
    warnings: ['Serie e ripetizioni mancanti o non riconosciute.'],
  };
}

function buildWeekSchemes(sub: SubtableColumn): Record<number, WeekScheme> {
  const map: Record<number, WeekScheme> = {};
  for (const [weekStr, raw] of Object.entries(sub.weeks)) {
    const w = Number(weekStr);
    const parsed = parseSchemeText(raw, { isWeeklySubtable: true });
    map[w] = {
      raw: parsed.raw,
      variantNote: parsed.variantNote,
      overrideExerciseName: parsed.overrideExerciseName,
      modifier: parsed.modifier,
      instruction: parsed.instruction,
      displayScheme: parsed.displayScheme,
      sets: parsed.sets,
      warnings: parsed.warnings,
    };
  }
  return map;
}

/**
 * Converte le tabelle estratte dal file in un'anteprima strutturata e modificabile.
 * Collega le varianti della tabella generale alle relative sottotabelle settimanali,
 * segnalando esplicitamente intestazioni duplicate, celle mancanti e notazioni ambigue.
 */
export function buildImportPreview(tables: RawTableData[], fileName: string): ParsedImportPreview {
  const globalWarnings: string[] = [];
  if (tables.length === 0) {
    return {
      sourceFileName: fileName,
      suggestedName: fileName.replace(/\.(docx|pdf)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Nuova scheda',
      totalWeeks: 1,
      dayLabels: { 1: 'Giorno 1', 2: 'Giorno 2', 3: 'Giorno 3', 4: 'Giorno 4' },
      exercises: [],
      subtables: [],
      globalWarnings: ['Nessuna tabella trovata nel file. Verifica che il documento contenga tabelle leggibili.'],
      rawTablesCount: 0,
    };
  }

  const generalTable = tables.find(isGeneralDayTable) ?? tables[0];
  const subtableList = tables.filter((t) => t.id !== generalTable.id && isSubtable(t));

  if (!isGeneralDayTable(generalTable)) {
    globalWarnings.push('La tabella principale dei 4 giorni non ha intestazioni standard: controlla assegnazione giorni in anteprima.');
  }

  // Costruisce le colonne delle sottotabelle (es. varianti Squat, Panca, Stacco)
  const subtables: SubtableColumn[] = [];
  let maxWeek = 1;

  subtableList.forEach((tbl, tIdx) => {
    const headerRow = tbl.rows[0] ?? [];
    for (let col = 1; col < headerRow.length; col++) {
      const header = (headerRow[col]?.text ?? '').replace(/\s+/g, ' ').trim();
      if (!header) continue;
      const weeks: Record<number, string> = {};
      for (let r = 1; r < tbl.rows.length; r++) {
        const wText = (tbl.rows[r][0]?.text ?? '').trim();
        const wMatch = wText.match(/\d{1,2}/);
        const wNum = wMatch ? Number(wMatch[0]) : r;
        if (wNum > maxWeek) maxWeek = wNum;
        const cellVal = (tbl.rows[r][col]?.text ?? '').trim();
        if (cellVal) {
          weeks[wNum] = cellVal;
        }
      }
      subtables.push({
        id: createId('sub'),
        header,
        tableIndex: tIdx,
        colIndex: col,
        lift: detectLiftFromName(header),
        weeks,
      });
    }
  });

  // Segnala eventuali intestazioni duplicate nelle sottotabelle (es. due colonne omonime)
  const headerCounts = new Map<string, number>();
  for (const s of subtables) {
    const k = norm(s.header);
    headerCounts.set(k, (headerCounts.get(k) ?? 0) + 1);
  }
  for (const [k, count] of headerCounts.entries()) {
    if (count > 1) {
      const label = subtables.find((s) => norm(s.header) === k)?.header ?? k;
      globalWarnings.push(
        `Trovate ${count} colonne con la stessa intestazione "${label}" nelle sottotabelle. Verifica l'abbinamento con i giorni nell'anteprima.`
      );
    }
  }

  // Day labels dalla prima riga della tabella generale
  const headerRow = generalTable.rows[0] ?? [];
  const dayLabels: Record<DayNumber, string> = {
    1: formatDayLabel(headerRow[0]?.text ?? '', 1),
    2: formatDayLabel(headerRow[1]?.text ?? '', 2),
    3: formatDayLabel(headerRow[2]?.text ?? '', 3),
    4: formatDayLabel(headerRow[3]?.text ?? '', 4),
  };

  // Costruisce la lista esercizi giorno per giorno (ordine naturale 1 -> 4)
  const exercises: ExercisePlan[] = [];
  const numCols = Math.min(4, headerRow.length || 4);
  for (let col = 0; col < numCols; col++) {
    const day = (col + 1) as DayNumber;
    let order = 0;
    for (let r = 1; r < generalTable.rows.length; r++) {
      const cell = generalTable.rows[r][col];
      if (!cell || !cell.text.trim()) continue;
      const split = splitExerciseNameAndScheme(cell.text);
      if (!split.name) continue;
      exercises.push({
        id: createId('ex'),
        day,
        order: order++,
        name: split.name,
        isSchema: split.isSchema,
        lift: detectLiftFromName(split.name),
        highlight: cell.highlight,
        baseSchemeRaw: split.baseSchemeRaw,
        warnings: [...split.warnings],
      });
    }
  }

  // Collega ogni esercizio marcato "SCHEMA" alla sottotabella corrispondente
  const usedSubIds = new Set<string>();

  // Se un lift ha intestazioni duplicate nelle sottotabelle,
  // evita che una singola voce generica rubi la colonna centrale fuori ordine.
  const liftsWithDuplicateHeaders = new Set<string>();
  for (const s of subtables) {
    if (s.lift !== 'none' && (headerCounts.get(norm(s.header)) ?? 0) > 1) {
      liftsWithDuplicateHeaders.add(s.lift);
    }
  }

  // Passaggio 1: match esatto per nome normalizzato (se univoco e senza omonimie sullo stesso lift)
  for (const ex of exercises) {
    if (!ex.isSchema) continue;
    if (liftsWithDuplicateHeaders.has(ex.lift)) continue;
    const exNorm = norm(ex.name);
    const exactMatches = subtables.filter((s) => norm(s.header) === exNorm && !usedSubIds.has(s.id));
    if (exactMatches.length === 1 && (headerCounts.get(exNorm) ?? 0) === 1) {
      const matched = exactMatches[0];
      ex.linkedSubtableId = matched.id;
      ex.variant = matched.header;
      ex.lift = matched.lift !== 'none' ? matched.lift : ex.lift;
      ex.weekSchemes = buildWeekSchemes(matched);
      usedSubIds.add(matched.id);
    }
  }

  // Passaggio 2: per le voci "SCHEMA" rimanenti con stesso lift,
  // assegna in ordine per lift e segnala esplicitamente eventuali casi ambigui!
  for (const ex of exercises) {
    if (!ex.isSchema || ex.linkedSubtableId) continue;
    const exNorm = norm(ex.name);

    // Match parziale non ancora usato dello stesso lift
    const candidatesSameLift = subtables.filter(
      (s) => !usedSubIds.has(s.id) && s.lift !== 'none' && s.lift === ex.lift
    );
    const partialTextMatch = subtables.find(
      (s) =>
        !usedSubIds.has(s.id) &&
        (norm(s.header).includes(exNorm) || exNorm.includes(norm(s.header)))
    );

    let chosen: SubtableColumn | undefined;
    if (candidatesSameLift.length > 0) {
      chosen = candidatesSameLift[0];
    } else if (partialTextMatch) {
      chosen = partialTextMatch;
    }

    if (chosen) {
      ex.linkedSubtableId = chosen.id;
      ex.variant = chosen.header;
      ex.lift = chosen.lift !== 'none' ? chosen.lift : ex.lift;
      ex.weekSchemes = buildWeekSchemes(chosen);
      usedSubIds.add(chosen.id);
    } else {
      ex.warnings.push('Nessuna sottotabella trovata per questa voce SCHEMA.');
    }
  }

  // Passaggio 3: segnala settimane vuote nelle sottotabelle collegate e analizza eventuali warning di schema
  for (const ex of exercises) {
    if (ex.isSchema && ex.weekSchemes) {
      for (let w = 1; w <= maxWeek; w++) {
        if (!ex.weekSchemes[w]) {
          ex.warnings.push(`Settimana ${w} mancante nella sottotabella collegata.`);
        }
      }
    } else if (!ex.isSchema && ex.baseSchemeRaw) {
      const parsed = parseSchemeText(ex.baseSchemeRaw);
      if (parsed.warnings.length > 0) {
        ex.warnings.push(...parsed.warnings);
      }
    }
  }

  const suggestedName =
    fileName
      .replace(/\.(docx|pdf)$/i, '')
      .replace(/_?Documenti_Google.*$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Scheda importata';

  return {
    sourceFileName: fileName,
    suggestedName,
    totalWeeks: maxWeek,
    dayLabels,
    exercises,
    subtables,
    globalWarnings: Array.from(new Set(globalWarnings)),
    rawTablesCount: tables.length,
  };
}

/**
 * Aggiorna il collegamento tra un esercizio e una specifica colonna di sottotabella.
 */
export function relinkExerciseToSubtable(
  exercise: ExercisePlan,
  subtable: SubtableColumn | undefined
): ExercisePlan {
  if (!subtable) {
    return {
      ...exercise,
      linkedSubtableId: undefined,
      weekSchemes: undefined,
      isSchema: false,
    };
  }
  return {
    ...exercise,
    isSchema: true,
    linkedSubtableId: subtable.id,
    variant: subtable.header,
    lift: subtable.lift !== 'none' ? subtable.lift : exercise.lift,
    weekSchemes: buildWeekSchemes(subtable),
    warnings: exercise.warnings.filter(
      (w) => !w.includes('Abbinato automaticamente') && !w.includes('Nessuna sottotabella')
    ),
  };
}
