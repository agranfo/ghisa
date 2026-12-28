export type LiftKey = 'squat' | 'panca' | 'stacco' | 'none';
export type CoreLift = 'squat' | 'panca' | 'stacco';
export type DayNumber = 1 | 2 | 3 | 4;

export interface MaxRecord {
  id: string;
  lift: CoreLift;
  weight: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface VariantOverride {
  lift?: LiftKey;
  customMaxKg?: number;
}

export interface SetPrescription {
  id: string;
  groupLabel?: string;
  sets: number;
  reps: string; // e.g. "6", "3,7,5", "10"
  percent?: number; // e.g. 75
  percentRef?: '1rm' | 'topset';
  rpe?: string; // e.g. "7", "8"
  raw: string;
  ambiguous?: boolean;
  warning?: string;
}

export interface WeekScheme {
  raw: string;
  variantNote?: string;
  overrideExerciseName?: string;
  modifier?: string;
  instruction?: string;
  displayScheme?: string;
  sets: SetPrescription[];
  warnings: string[];
}

export interface ExercisePlan {
  id: string;
  day: DayNumber;
  order: number;
  name: string;
  variant?: string;
  isSchema: boolean;
  linkedSubtableId?: string;
  lift: LiftKey;
  highlight?: boolean;
  baseSchemeRaw: string;
  restSec?: number;
  notes?: string;
  warnings: string[];
  weekSchemes?: Record<number, WeekScheme>;
}

export interface SubtableColumn {
  id: string;
  header: string;
  tableIndex: number;
  colIndex: number;
  lift: LiftKey;
  weeks: Record<number, string>;
}

export interface WorkoutProgram {
  id: string;
  name: string;
  importedAt: string;
  sourceFileName: string;
  totalWeeks: number;
  activeWeek: number;
  dayLabels: Record<DayNumber, string>;
  exercises: ExercisePlan[];
  subtables: SubtableColumn[];
}

export interface LoggedSet {
  id: string;
  completed: boolean;
  repsLabel: string;
  percent?: number;
  targetKg?: number;
  actualKg?: number | null;
  percentRef?: '1rm' | 'topset';
  rpe?: string;
  groupLabel?: string;
  isTopSet?: boolean;
}

export interface LoggedExercise {
  exerciseId: string;
  name: string;
  variant?: string;
  lift: LiftKey;
  rawScheme: string;
  indication?: string;
  notes: string;
  topSetKg?: number;
  topSetSource?: string;
  restSec?: number;
  sets: LoggedSet[];
  snapshotMaxKg?: number;
  snapshotMaxSource?: 'custom' | CoreLift | 'none';
  snapshotRoundingStep?: number;
  warnings?: string[];
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD
  day: DayNumber;
  week: number;
  programId?: string;
  programName?: string;
  startedAt: string;
  completedAt?: string;
  status: 'in_progress' | 'completed';
  skipped?: boolean;
  exercises: LoggedExercise[];
  sessionNote?: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  roundingStep: number;
  defaultRestSec: number;
  variantOverrides: Record<string, VariantOverride>;
  lastCompletedDay?: DayNumber;
  activeProgramId?: string;
  lastBackupAt?: string;
}

export interface BackupPayload {
  app: 'ghisa';
  version: 1;
  exportedAt: string;
  programs: WorkoutProgram[];
  sessions: WorkoutSession[];
  maxes: MaxRecord[];
  settings: AppSettings;
}

export interface RawTableData {
  id: string;
  page?: number;
  rows: { text: string; highlight?: boolean }[][];
}

export interface ParsedImportPreview {
  sourceFileName: string;
  suggestedName: string;
  totalWeeks: number;
  dayLabels: Record<DayNumber, string>;
  exercises: ExercisePlan[];
  subtables: SubtableColumn[];
  globalWarnings: string[];
  rawTablesCount: number;
}
