import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  BackupPayload,
  MaxRecord,
  WorkoutProgram,
  WorkoutSession,
} from './types';
import {
  DEFAULT_SETTINGS,
  mergeSettingsForImport,
  sanitizeSettings,
  serializeBackupJSON,
  validateBackupPayload,
} from './utils/backup';

export { DEFAULT_SETTINGS, validateBackupPayload };

interface GhisaDB extends DBSchema {
  programs: {
    key: string;
    value: WorkoutProgram;
  };
  sessions: {
    key: string;
    value: WorkoutSession;
    indexes: {
      'by-date': string;
      'by-status': string;
    };
  };
  maxes: {
    key: string;
    value: MaxRecord;
    indexes: {
      'by-lift': string;
      'by-date': string;
    };
  };
  kv: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<GhisaDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<GhisaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GhisaDB>('ghisa-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('programs')) {
          db.createObjectStore('programs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sessions')) {
          const store = db.createObjectStore('sessions', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
          store.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('maxes')) {
          const store = db.createObjectStore('maxes', { keyPath: 'id' });
          store.createIndex('by-lift', 'lift');
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllData(): Promise<{
  programs: WorkoutProgram[];
  sessions: WorkoutSession[];
  maxes: MaxRecord[];
  settings: AppSettings;
}> {
  const db = await getDB();
  const [programs, sessions, maxes, rawSettings] = await Promise.all([
    db.getAll('programs'),
    db.getAll('sessions'),
    db.getAll('maxes'),
    db.get('kv', 'settings'),
  ]);

  const settings = sanitizeSettings(rawSettings);

  programs.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  sessions.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt);
  });
  maxes.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.id.localeCompare(a.id);
  });

  return { programs, sessions, maxes, settings };
}

export async function saveProgram(program: WorkoutProgram): Promise<void> {
  const db = await getDB();
  await db.put('programs', program);
}

export async function deleteProgram(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('programs', id);
}

export async function saveSession(session: WorkoutSession): Promise<void> {
  const db = await getDB();
  await db.put('sessions', session);
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('sessions', id);
}

export async function saveMaxRecord(record: MaxRecord): Promise<void> {
  const db = await getDB();
  await db.put('maxes', record);
}

export async function deleteMaxRecord(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('maxes', id);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('kv', sanitizeSettings(settings), 'settings');
}

export async function clearAllData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['programs', 'sessions', 'maxes', 'kv'], 'readwrite');
  await Promise.all([
    tx.objectStore('programs').clear(),
    tx.objectStore('sessions').clear(),
    tx.objectStore('maxes').clear(),
    tx.objectStore('kv').clear(),
  ]);
  await tx.done;
}

export async function exportBackupJSON(): Promise<string> {
  const data = await loadAllData();
  return serializeBackupJSON(data);
}

export async function importBackupData(
  payload: BackupPayload,
  mode: 'replace' | 'merge'
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['programs', 'sessions', 'maxes', 'kv'], 'readwrite');

  if (mode === 'replace') {
    await Promise.all([
      tx.objectStore('programs').clear(),
      tx.objectStore('sessions').clear(),
      tx.objectStore('maxes').clear(),
    ]);
  }

  for (const p of payload.programs) {
    await tx.objectStore('programs').put(p);
  }
  for (const s of payload.sessions) {
    await tx.objectStore('sessions').put(s);
  }
  for (const m of payload.maxes) {
    await tx.objectStore('maxes').put(m);
  }

  const current =
    mode === 'merge'
      ? ((await tx.objectStore('kv').get('settings')) as Partial<AppSettings> | undefined)
      : undefined;
  await tx.objectStore('kv').put(
    mergeSettingsForImport(current, payload.settings, mode),
    'settings'
  );

  await tx.done;
}
