import type {
  AppSettings,
  BackupPayload,
  MaxRecord,
  VariantOverride,
  WorkoutProgram,
  WorkoutSession,
} from '../types';

export const BACKUP_APP_ID = 'ghisa' as const;
export const BACKUP_VERSION = 1 as const;
export const DEFAULT_REST_SEC = 120;
export const BACKUP_REMINDER_DAYS = 14;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  roundingStep: 2.5,
  defaultRestSec: DEFAULT_REST_SEC,
  variantOverrides: {},
};

export interface AppDataSnapshot {
  programs: WorkoutProgram[];
  sessions: WorkoutSession[];
  maxes: MaxRecord[];
  settings: AppSettings;
}

export interface BackupSummary {
  programsCount: number;
  sessionsCount: number;
  maxesCount: number;
  isEmpty: boolean;
}

function sanitizeVariantOverrides(raw: unknown): Record<string, VariantOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, VariantOverride> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const entry: VariantOverride = {};
    if (
      obj.lift === 'squat' ||
      obj.lift === 'panca' ||
      obj.lift === 'stacco' ||
      obj.lift === 'none'
    ) {
      entry.lift = obj.lift;
    }
    if (typeof obj.customMaxKg === 'number' && Number.isFinite(obj.customMaxKg) && obj.customMaxKg > 0) {
      entry.customMaxKg = obj.customMaxKg;
    }
    if (entry.lift !== undefined || entry.customMaxKg !== undefined) {
      out[key] = entry;
    }
  }
  return out;
}

export function sanitizeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS, variantOverrides: {} };
  }
  const obj = raw as Record<string, unknown>;
  const theme = obj.theme === 'light' || obj.theme === 'dark' ? obj.theme : DEFAULT_SETTINGS.theme;
  const roundingStep =
    typeof obj.roundingStep === 'number' && Number.isFinite(obj.roundingStep) && obj.roundingStep > 0
      ? obj.roundingStep
      : DEFAULT_SETTINGS.roundingStep;
  const defaultRestSec =
    typeof obj.defaultRestSec === 'number' &&
    Number.isFinite(obj.defaultRestSec) &&
    obj.defaultRestSec > 0 &&
    obj.defaultRestSec <= 1800
      ? Math.round(obj.defaultRestSec)
      : DEFAULT_SETTINGS.defaultRestSec;
  const lastCompletedDay =
    obj.lastCompletedDay === 1 ||
    obj.lastCompletedDay === 2 ||
    obj.lastCompletedDay === 3 ||
    obj.lastCompletedDay === 4
      ? obj.lastCompletedDay
      : undefined;
  const activeProgramId = typeof obj.activeProgramId === 'string' ? obj.activeProgramId : undefined;
  const lastBackupAt =
    typeof obj.lastBackupAt === 'string' && !Number.isNaN(Date.parse(obj.lastBackupAt))
      ? obj.lastBackupAt
      : undefined;

  return {
    theme,
    roundingStep,
    defaultRestSec,
    variantOverrides: sanitizeVariantOverrides(obj.variantOverrides),
    ...(lastCompletedDay !== undefined ? { lastCompletedDay } : {}),
    ...(activeProgramId !== undefined ? { activeProgramId } : {}),
    ...(lastBackupAt !== undefined ? { lastBackupAt } : {}),
  };
}

export function buildBackupPayload(data: AppDataSnapshot, exportedAt = new Date().toISOString()): BackupPayload {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt,
    programs: data.programs,
    sessions: data.sessions,
    maxes: data.maxes,
    settings: sanitizeSettings(data.settings),
  };
}

export function serializeBackupJSON(data: AppDataSnapshot, exportedAt?: string): string {
  return JSON.stringify(buildBackupPayload(data, exportedAt), null, 2);
}

export function summarizeBackupPayload(payload: BackupPayload): BackupSummary {
  const programsCount = payload.programs.length;
  const sessionsCount = payload.sessions.length;
  const maxesCount = payload.maxes.length;
  return {
    programsCount,
    sessionsCount,
    maxesCount,
    isEmpty: programsCount === 0 && sessionsCount === 0 && maxesCount === 0,
  };
}

export function daysSinceBackup(lastBackupAt: string | undefined, nowMs: number = Date.now()): number | null {
  if (!lastBackupAt) return null;
  const ts = Date.parse(lastBackupAt);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24)));
}

export function shouldRemindBackup(
  lastBackupAt: string | undefined,
  hasData: boolean,
  nowMs: number = Date.now()
): boolean {
  if (!hasData) return false;
  const days = daysSinceBackup(lastBackupAt, nowMs);
  if (days === null) return true;
  return days >= BACKUP_REMINDER_DAYS;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '';
}

function isValidLift(v: unknown): boolean {
  return v === 'squat' || v === 'panca' || v === 'stacco' || v === 'none';
}

function validateProgramRecord(item: unknown, idx: number): void {
  if (!isPlainObject(item) || !isNonEmptyString(item.id)) {
    throw new Error(`Struttura backup non valida: scheda #${idx + 1} senza identificativo valido.`);
  }
  if (!isNonEmptyString(item.name)) {
    throw new Error(`Struttura backup non valida: scheda "${item.id}" senza nome.`);
  }
  if (!Array.isArray(item.exercises)) {
    throw new Error(`Struttura backup non valida: scheda "${item.name}" con elenco esercizi non valido.`);
  }
}

function validateSetRecord(item: unknown, sessionLabel: string, exIdx: number, setIdx: number): void {
  if (!isPlainObject(item) || !isNonEmptyString(item.id)) {
    throw new Error(
      `Struttura backup non valida: serie #${setIdx + 1} dell'esercizio #${exIdx + 1} (${sessionLabel}) senza id valido.`
    );
  }
  if (typeof item.completed !== 'boolean') {
    throw new Error(
      `Struttura backup non valida: campo "completed" mancante o errato nella serie #${setIdx + 1} (${sessionLabel}).`
    );
  }
  if (typeof item.repsLabel !== 'string') {
    throw new Error(
      `Struttura backup non valida: campo "repsLabel" mancante o errato nella serie #${setIdx + 1} (${sessionLabel}).`
    );
  }
  if (
    item.actualKg !== undefined &&
    item.actualKg !== null &&
    (typeof item.actualKg !== 'number' || !Number.isFinite(item.actualKg))
  ) {
    throw new Error(
      `Struttura backup non valida: peso effettivo non numerico nella serie #${setIdx + 1} (${sessionLabel}).`
    );
  }
  if (item.targetKg !== undefined && (typeof item.targetKg !== 'number' || !Number.isFinite(item.targetKg))) {
    throw new Error(
      `Struttura backup non valida: peso target non numerico nella serie #${setIdx + 1} (${sessionLabel}).`
    );
  }
}

function validateExerciseRecord(item: unknown, sessionLabel: string, exIdx: number): void {
  if (!isPlainObject(item) || !isNonEmptyString(item.exerciseId)) {
    throw new Error(
      `Struttura backup non valida: esercizio #${exIdx + 1} (${sessionLabel}) senza "exerciseId" valido.`
    );
  }
  if (typeof item.name !== 'string') {
    throw new Error(
      `Struttura backup non valida: esercizio #${exIdx + 1} (${sessionLabel}) senza nome valido.`
    );
  }
  if (!isValidLift(item.lift)) {
    throw new Error(
      `Struttura backup non valida: alzata non valida nell'esercizio "${item.name}" (${sessionLabel}).`
    );
  }
  if (typeof item.rawScheme !== 'string') {
    throw new Error(
      `Struttura backup non valida: schema non valido nell'esercizio "${item.name}" (${sessionLabel}).`
    );
  }
  if (typeof item.notes !== 'string') {
    throw new Error(
      `Struttura backup non valida: note non valide nell'esercizio "${item.name}" (${sessionLabel}).`
    );
  }
  if (!Array.isArray(item.sets)) {
    throw new Error(
      `Struttura backup non valida: elenco serie mancante nell'esercizio "${item.name}" (${sessionLabel}).`
    );
  }
  item.sets.forEach((s, setIdx) => validateSetRecord(s, sessionLabel, exIdx, setIdx));
}

function validateSessionRecord(item: unknown, idx: number): void {
  if (!isPlainObject(item) || !isNonEmptyString(item.id)) {
    throw new Error(`Struttura backup non valida: seduta #${idx + 1} senza identificativo valido.`);
  }
  const label = `seduta ${item.id}`;
  if (!isNonEmptyString(item.date) || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    throw new Error(`Struttura backup non valida: data non valida nella ${label}.`);
  }
  if (item.day !== 1 && item.day !== 2 && item.day !== 3 && item.day !== 4) {
    throw new Error(`Struttura backup non valida: giorno non valido nella ${label}.`);
  }
  if (typeof item.week !== 'number' || !Number.isFinite(item.week) || item.week < 1) {
    throw new Error(`Struttura backup non valida: settimana non valida nella ${label}.`);
  }
  if (item.status !== 'in_progress' && item.status !== 'completed') {
    throw new Error(`Struttura backup non valida: stato non valido nella ${label}.`);
  }
  if (item.skipped !== undefined && typeof item.skipped !== 'boolean') {
    throw new Error(`Struttura backup non valida: campo "skipped" non valido nella ${label}.`);
  }
  if (!Array.isArray(item.exercises)) {
    throw new Error(`Struttura backup non valida: elenco esercizi mancante nella ${label}.`);
  }
  item.exercises.forEach((ex, exIdx) => validateExerciseRecord(ex, label, exIdx));
}

function validateMaxRecord(item: unknown, idx: number): void {
  if (!isPlainObject(item) || !isNonEmptyString(item.id)) {
    throw new Error(`Struttura backup non valida: massimale #${idx + 1} senza identificativo valido.`);
  }
  if (item.lift !== 'squat' && item.lift !== 'panca' && item.lift !== 'stacco') {
    throw new Error(`Struttura backup non valida: alzata non valida nel massimale #${idx + 1}.`);
  }
  if (typeof item.weight !== 'number' || !Number.isFinite(item.weight) || item.weight <= 0) {
    throw new Error(`Struttura backup non valida: peso non valido nel massimale #${idx + 1}.`);
  }
  if (!isNonEmptyString(item.date) || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    throw new Error(`Struttura backup non valida: data non valida nel massimale #${idx + 1}.`);
  }
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!isPlainObject(raw)) {
    throw new Error('File JSON non valido.');
  }
  if (raw.app !== BACKUP_APP_ID) {
    throw new Error('File non riconosciuto: il campo "app" deve essere "ghisa".');
  }
  if (raw.version !== BACKUP_VERSION) {
    throw new Error(`Versione backup non supportata (${String(raw.version)}). Attesa versione ${BACKUP_VERSION}.`);
  }
  if (!Array.isArray(raw.programs) || !Array.isArray(raw.sessions) || !Array.isArray(raw.maxes)) {
    throw new Error('Struttura backup non riconosciuta (mancano schede, sedute o massimali).');
  }

  raw.programs.forEach((p, idx) => validateProgramRecord(p, idx));
  raw.sessions.forEach((s, idx) => validateSessionRecord(s, idx));
  raw.maxes.forEach((m, idx) => validateMaxRecord(m, idx));

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
    programs: raw.programs as WorkoutProgram[],
    sessions: raw.sessions as WorkoutSession[],
    maxes: raw.maxes as MaxRecord[],
    settings: sanitizeSettings(raw.settings),
  };
}

export function parseBackupJSON(jsonText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Il file selezionato non contiene JSON valido.');
  }
  return validateBackupPayload(parsed);
}

export function mergeSettingsForImport(
  current: Partial<AppSettings> | undefined,
  incoming: AppSettings,
  mode: 'replace' | 'merge'
): AppSettings {
  const safeIncoming = sanitizeSettings(incoming);
  if (mode === 'replace') {
    return safeIncoming;
  }
  const safeCurrent = current ? sanitizeSettings({ ...DEFAULT_SETTINGS, ...current }) : undefined;
  if (!safeCurrent) {
    return safeIncoming;
  }
  return {
    ...DEFAULT_SETTINGS,
    ...safeIncoming,
    ...safeCurrent,
    variantOverrides: {
      ...safeIncoming.variantOverrides,
      ...safeCurrent.variantOverrides,
    },
  };
}
