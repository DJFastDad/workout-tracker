import { addWeeks } from 'date-fns';
import { db } from './db';
import { stamp, nowIso } from './ids';
import { settingsRepo } from './repo';
import { completedSetsFor, effectiveLoadKg, isDone } from './derived';
import { progressView } from '../config';
import { countMuscleSets } from '../domain/muscles';
import { buildWeekReport, dayKey, weekKey, weekStartOf, type WeekReport } from '../domain/weekly';
import { exerciseSessions, repTable, type Session } from '../domain/trends';
import type { BodyMetric, Exercise, LoggedSet, PersonalRecord, ProgressPhoto } from './types';

// ---- exercise detail ----

export interface ExerciseDetail {
  exercise: Exercise;
  records: PersonalRecord[];
  repTable: { reps: number; valueKg: number | null }[];
  sessions: Session[];
}

export async function getExerciseDetail(exerciseId: string): Promise<ExerciseDetail | null> {
  const exercise = await db.exercises.get(exerciseId);
  if (!exercise) return null;
  const sets = await completedSetsFor(exerciseId);
  const records = await db.personalRecords.filter((r) => r.exerciseId === exerciseId).toArray();
  const sessions = exerciseSessions(
    sets.map((s) => ({
      workoutId: s.workoutId,
      completedAt: s.completedAt,
      setType: s.setType,
      loadKg: effectiveLoadKg(s, exercise),
      addedKg: s.weightKg,
      reps: s.reps,
      rpe: s.rpe,
      e1rmKg: s.e1rmKg,
      isPr: s.isPr,
    })),
  );
  return {
    exercise,
    records,
    repTable: repTable(records.filter((r) => r.recordType === 'repsAtN')),
    sessions,
  };
}

export interface PerformedExercise {
  exercise: Exercise;
  sets: number;
  lastAt: string;
}

/** Exercises with at least one completed set, most recently done first. */
export async function listPerformedExercises(): Promise<PerformedExercise[]> {
  const sets = (await db.loggedSets.toArray()).filter(isDone);
  const by = new Map<string, { sets: number; lastAt: string }>();
  for (const s of sets) {
    const e = by.get(s.exerciseId) ?? { sets: 0, lastAt: '' };
    e.sets += 1;
    if (s.completedAt > e.lastAt) e.lastAt = s.completedAt;
    by.set(s.exerciseId, e);
  }
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  return [...by.entries()]
    .flatMap(([id, v]) => (exercises.has(id) ? [{ exercise: exercises.get(id)!, ...v }] : []))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

// ---- PR board ----

export interface PrEntry {
  set: LoggedSet;
  exercise: Exercise;
  loadKg: number;
}

export async function recentPrs(limit: number = progressView.recentPrs): Promise<PrEntry[]> {
  const prs = (await db.loggedSets.filter((s) => s.isPr && s.completedAt !== null).toArray()).sort(
    (a, b) => (b.completedAt as string).localeCompare(a.completedAt as string),
  );
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out: PrEntry[] = [];
  for (const set of prs) {
    // One line per exercise and day keeps a session of several records readable.
    const key = `${set.exerciseId}|${(set.completedAt as string).slice(0, 10)}`;
    const exercise = exercises.get(set.exerciseId);
    if (!exercise || seen.has(key)) continue;
    seen.add(key);
    out.push({ set, exercise, loadKg: effectiveLoadKg(set, exercise) });
    if (out.length >= limit) break;
  }
  return out;
}

// ---- weekly report ----

export interface ReportResult {
  report: WeekReport;
  cached: boolean;
}

/** Read-only: returns the cached report when there is one, otherwise computes it. Safe inside a live query. */
export async function readWeeklyReport(date: Date): Promise<ReportResult> {
  const settings = await settingsRepo.get();
  const start = weekStartOf(date, settings.weekStartDay);
  const key = dayKey(start);
  const cached = await db.weeklyReports.where('weekStart').equals(key).first();
  if (cached) {
    const { workouts, minutes, volumeKg, prs, muscles, streakWeeks } = cached;
    return {
      report: { weekStart: key, workouts, minutes, volumeKg, prs, muscles, streakWeeks },
      cached: true,
    };
  }
  const workouts = (
    await db.workouts.filter((w) => w.endedAt !== null && !w.deletedAt).toArray()
  ).map((w) => ({ id: w.id, startedAt: w.startedAt, endedAt: w.endedAt }));
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const ids = new Set(workouts.map((w) => w.id));
  const sets = (await db.loggedSets.toArray())
    .filter((s) => isDone(s) && ids.has(s.workoutId))
    .map((s) => ({
      workoutId: s.workoutId,
      setType: s.setType,
      weightKg: effectiveLoadKg(s, exercises.get(s.exerciseId)),
      reps: s.reps,
      isPr: s.isPr,
      primary: exercises.get(s.exerciseId)?.primaryMuscles ?? [],
      secondary: exercises.get(s.exerciseId)?.secondaryMuscles ?? [],
    }));
  const report = buildWeekReport(start, workouts, sets, workouts, settings.weekStartDay, (list) =>
    countMuscleSets(list),
  );
  return { report, cached: false };
}

export async function cacheWeeklyReport(report: WeekReport): Promise<void> {
  const existing = await db.weeklyReports.where('weekStart').equals(report.weekStart).first();
  if (!existing) await db.weeklyReports.add({ ...stamp({}), ...report });
}

/** Computed from the logs, cached in weeklyReports, and cleared whenever sets change. */
export async function getWeeklyReport(date: Date): Promise<WeekReport> {
  const r = await readWeeklyReport(date);
  if (!r.cached) await cacheWeeklyReport(r.report);
  return r.report;
}

export { weekKey, addWeeks };

// ---- history calendar ----

export interface DayWorkout {
  id: string;
  name: string;
  startedAt: string;
}

export async function workoutsByDay(
  year: number,
  month: number,
): Promise<Record<string, DayWorkout[]>> {
  const from = new Date(year, month, 1).toISOString();
  const to = new Date(year, month + 1, 1).toISOString();
  const rows = await db.workouts
    .where('startedAt')
    .between(from, to, true, false)
    .filter((w) => w.endedAt !== null && !w.deletedAt)
    .toArray();
  const out: Record<string, DayWorkout[]> = {};
  for (const w of rows.sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const k = dayKey(new Date(w.startedAt));
    (out[k] ??= []).push({ id: w.id, name: w.name, startedAt: w.startedAt });
  }
  return out;
}

// ---- bodyweight ----

export const listBodyMetrics = () => db.bodyMetrics.orderBy('date').toArray();

/** One entry per day: logging again on the same date replaces it. The newest entry becomes the profile bodyweight. */
export async function saveBodyweight(date: string, bodyweightKg: number): Promise<void> {
  if (!(bodyweightKg > 0 && bodyweightKg < 700)) throw new Error('Enter a realistic bodyweight');
  const existing = await db.bodyMetrics.where('date').equals(date).first();
  if (existing) await db.bodyMetrics.update(existing.id, { bodyweightKg, updatedAt: nowIso() });
  else await db.bodyMetrics.add({ ...stamp({}), date, bodyweightKg } as BodyMetric);
  await syncProfileBodyweight();
}

export async function deleteBodyweight(id: string): Promise<void> {
  await db.bodyMetrics.delete(id);
  await syncProfileBodyweight();
}

async function syncProfileBodyweight(): Promise<void> {
  const all = await listBodyMetrics();
  const latest = all[all.length - 1];
  if (latest) await settingsRepo.update({ bodyweightKg: latest.bodyweightKg });
}

// ---- photos ----

/** Scales an image down so a few dozen photos do not fill the device. Falls back to the original file. */
export async function shrinkImage(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, progressView.photoMaxEdgePx / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const out = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, 'image/jpeg', progressView.photoQuality),
    );
    return out ?? file;
  } catch {
    return file;
  }
}

export async function addPhoto(
  file: Blob,
  note: string,
  takenAt: string = nowIso(),
): Promise<void> {
  const blob = await shrinkImage(file);
  await db.progressPhotos.add({ ...stamp({}), takenAt, blob, note } as ProgressPhoto);
}

export const listPhotos = () => db.progressPhotos.orderBy('takenAt').reverse().toArray();
export const deletePhoto = (id: string) => db.progressPhotos.delete(id);
