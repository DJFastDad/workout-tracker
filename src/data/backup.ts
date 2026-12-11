import { format } from 'date-fns';
import { db } from './db';
import { nowIso } from './ids';
import { rebuildDerivedData, isDone } from './derived';
import { settingsRepo } from './repo';
import { schemaVersion } from '../config';
import { displayWeight } from '../domain/units';

export const BACKUP_APP = 'lifting-tracker';

/** Every table, in the order rows can be restored. */
export const TABLE_NAMES = [
  'settings',
  'exercises',
  'programs',
  'programDays',
  'programExercises',
  'programSets',
  'userPrograms',
  'workouts',
  'workoutExercises',
  'loggedSets',
  'personalRecords',
  'bodyMetrics',
  'progressPhotos',
  'weeklyReports',
] as const;
export type TableName = (typeof TABLE_NAMES)[number];

export interface PhotoBlob {
  type: string;
  base64: string;
}

export interface Backup {
  app: typeof BACKUP_APP;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<TableName, Record<string, unknown>[]>;
}

export const backupFilename = (d: Date = new Date()) =>
  `lifting-backup-${format(d, 'yyyy-MM-dd')}.json`;

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function base64ToBlob(base64: string, type: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Reads every table into one object. Photos become base64. */
export async function exportAll(now: Date = new Date()): Promise<Backup> {
  const tables = {} as Backup['tables'];
  for (const name of TABLE_NAMES) {
    const rows = (await db.table(name).toArray()) as Record<string, unknown>[];
    if (name === 'progressPhotos') {
      tables[name] = await Promise.all(
        rows.map(async (r) => {
          const blob = r.blob as Blob;
          const photo: PhotoBlob = { type: blob.type, base64: await blobToBase64(blob) };
          return { ...r, blob: photo };
        }),
      );
    } else tables[name] = rows;
  }
  return { app: BACKUP_APP, schemaVersion, exportedAt: now.toISOString(), tables };
}

export interface BackupPreview {
  ok: boolean;
  error?: string;
  exportedAt?: string;
  counts: Partial<Record<TableName, number>>;
  data?: Backup;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks a file's text and says what is in it. Never touches the database. */
export function parseBackup(text: string): BackupPreview {
  const fail = (error: string): BackupPreview => ({ ok: false, error, counts: {} });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('That file is not valid JSON, so it is not a backup from this app.');
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP)
    return fail('That file is not a Lifting Tracker backup.');
  if (typeof raw.schemaVersion !== 'number') return fail('The backup has no version number.');
  if (raw.schemaVersion > schemaVersion)
    return fail(
      `This backup was made by a newer version of the app (format ${raw.schemaVersion}). Update the app first.`,
    );
  if (raw.schemaVersion < 1) return fail('Unsupported backup format.');
  if (!isObj(raw.tables)) return fail('The backup has no data tables.');
  const counts: Partial<Record<TableName, number>> = {};
  for (const name of TABLE_NAMES) {
    const rows = raw.tables[name];
    if (rows === undefined) {
      counts[name] = 0;
      continue;
    }
    if (!Array.isArray(rows)) return fail(`The "${name}" table is damaged.`);
    for (const r of rows)
      if (!isObj(r) || typeof r.id !== 'string')
        return fail(`A row in "${name}" is missing its id, so the backup looks damaged.`);
    if (name === 'progressPhotos')
      for (const r of rows as Record<string, unknown>[]) {
        const b = r.blob;
        if (!isObj(b) || typeof b.base64 !== 'string' || typeof b.type !== 'string')
          return fail('A photo in the backup is damaged.');
      }
    counts[name] = rows.length;
  }
  const tables = Object.fromEntries(
    TABLE_NAMES.map((n) => [n, (raw.tables as Record<string, unknown[]>)[n] ?? []]),
  ) as Backup['tables'];
  return {
    ok: true,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined,
    counts,
    data: {
      app: BACKUP_APP,
      schemaVersion: raw.schemaVersion,
      exportedAt: String(raw.exportedAt ?? ''),
      tables,
    },
  };
}

export type ImportMode = 'replace' | 'merge';

export interface ImportResult {
  added: Partial<Record<TableName, number>>;
  skipped: number;
}

function toRow(name: TableName, r: Record<string, unknown>): Record<string, unknown> {
  if (name !== 'progressPhotos') return r;
  const p = r.blob as PhotoBlob;
  return { ...r, blob: base64ToBlob(p.base64, p.type) };
}

/**
 * Restores a validated backup. Replace swaps everything (the caller makes the safety export first,
 * see `beforeReplace`). Merge adds rows whose ids are not already present and keeps current settings.
 */
export async function importBackup(
  data: Backup,
  mode: ImportMode,
  opts: { beforeReplace?: () => Promise<void> } = {},
): Promise<ImportResult> {
  if (mode === 'replace') await opts.beforeReplace?.();
  const result: ImportResult = { added: {}, skipped: 0 };
  await db.transaction(
    'rw',
    TABLE_NAMES.map((n) => db.table(n)),
    async () => {
      for (const name of TABLE_NAMES) {
        const table = db.table(name);
        let rows = data.tables[name].map((r) => toRow(name, r));
        if (mode === 'replace') {
          await table.clear();
        } else {
          if (name === 'settings') {
            result.skipped += rows.length;
            continue;
          }
          const existing = new Set((await table.toCollection().primaryKeys()) as string[]);
          const fresh = rows.filter((r) => !existing.has(r.id as string));
          result.skipped += rows.length - fresh.length;
          rows = fresh;
        }
        if (rows.length) await table.bulkPut(rows);
        result.added[name] = rows.length;
      }
    },
  );
  // A replace restores the derived tables exactly as saved; a merge can mix sources, so recompute.
  if (mode === 'merge') await rebuildDerivedData();
  await settingsRepo.get(); // makes sure a settings row exists after a replace with an empty table
  return result;
}

/** Wipes everything the app stored. The caller shows the confirmation and offers a backup first. */
export async function eraseAll(): Promise<void> {
  await db.transaction(
    'rw',
    TABLE_NAMES.map((n) => db.table(n)),
    async () => {
      for (const name of TABLE_NAMES) await db.table(name).clear();
    },
  );
}

// ---- CSV ----

export const CSV_COLUMNS = [
  'date',
  'workout',
  'exercise',
  'set',
  'type',
  'weight_kg',
  'weight_display',
  'reps',
  'rpe',
  'rir',
  'e1rm_kg',
  'is_pr',
] as const;

/** Quotes a field. Text that a spreadsheet could read as a formula gets a leading apostrophe. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every completed set as one row. weight_display is the number in the unit set in Settings. */
export async function setsToCsv(): Promise<string> {
  const settings = await settingsRepo.get();
  const workouts = new Map((await db.workouts.toArray()).map((w) => [w.id, w]));
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const sets = (await db.loggedSets.toArray())
    .filter(isDone)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.setIndex - b.setIndex);
  const lines = [CSV_COLUMNS.join(',')];
  for (const s of sets) {
    const w = workouts.get(s.workoutId);
    lines.push(
      [
        w
          ? format(new Date(w.startedAt), 'yyyy-MM-dd')
          : format(new Date(s.completedAt), 'yyyy-MM-dd'),
        w?.name ?? '',
        exercises.get(s.exerciseId)?.name ?? '',
        s.setIndex + 1,
        s.setType,
        s.weightKg,
        displayWeight(s.weightKg, settings.unit),
        s.reps,
        s.rpe,
        s.rir,
        s.e1rmKg === null ? null : Math.round(s.e1rmKg * 100) / 100,
        s.isPr ? 'true' : 'false',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export async function markBackedUp(): Promise<void> {
  await settingsRepo.update({ lastBackupAt: nowIso() });
}
