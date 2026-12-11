import { db } from './db';
import { stamp } from './ids';
import { computeRecords, e1rmOfSet, type RecordSet } from '../domain/records';
import type { Exercise, LoggedSet } from './types';

/** Load used for records and e1RM. Bodyweight lifts count bodyweight plus added weight. */
export function effectiveLoadKg(
  set: Pick<LoggedSet, 'weightKg' | 'bodyweightKg'>,
  exercise: Pick<Exercise, 'equipment'> | undefined,
): number {
  return exercise?.equipment === 'bodyweight'
    ? set.weightKg + (set.bodyweightKg ?? 0)
    : set.weightKg;
}

export const isDone = (s: LoggedSet): s is LoggedSet & { completedAt: string } =>
  s.completedAt !== null;

/** Completed sets of one exercise, oldest first. */
export async function completedSetsFor(
  exerciseId: string,
): Promise<(LoggedSet & { completedAt: string })[]> {
  const rows = await db.loggedSets
    .where('[exerciseId+completedAt]')
    .between([exerciseId, ''], [exerciseId, '\uffff'], true, true)
    .toArray();
  return rows.filter(isDone);
}

/**
 * Recomputes records, PR flags and e1RM for one exercise from its logged sets.
 * Called after any set is completed, edited or deleted.
 */
export async function rebuildExercise(exerciseId: string): Promise<void> {
  const exercise = await db.exercises.get(exerciseId);
  const sets = await completedSetsFor(exerciseId);
  const recordSets: RecordSet[] = sets.map((s) => ({
    id: s.id,
    exerciseId,
    weightKg: effectiveLoadKg(s, exercise),
    reps: s.reps,
    rir: s.rir,
    setType: s.setType,
    completedAt: s.completedAt,
  }));
  const { records, prSetIds } = computeRecords(recordSets);

  await db.transaction('rw', [db.loggedSets, db.personalRecords, db.weeklyReports], async () => {
    await db.personalRecords.filter((r) => r.exerciseId === exerciseId).delete();
    await db.personalRecords.bulkAdd(
      records.map((r) => ({ ...stamp({}), ...r, repCount: r.repCount ?? 0 })),
    );
    for (const s of sets) {
      const isPr = prSetIds.has(s.id);
      const e1rm = e1rmOfSet({ weightKg: effectiveLoadKg(s, exercise), reps: s.reps, rir: s.rir });
      if (s.isPr !== isPr || s.e1rmKg !== e1rm)
        await db.loggedSets.update(s.id, { isPr, e1rmKg: e1rm });
    }
    await db.weeklyReports.clear();
  });
}

/** Recomputes every derived value from loggedSets. Safe to run at any time. */
export async function rebuildDerivedData(): Promise<{ exercises: number }> {
  const withSets = (await db.loggedSets.orderBy('exerciseId').uniqueKeys()) as string[];
  const withRecords = new Set((await db.personalRecords.toArray()).map((r) => r.exerciseId));
  for (const id of withSets) withRecords.delete(id);
  // Records for exercises that no longer have any sets are dropped.
  for (const id of withRecords)
    await db.personalRecords.filter((r) => r.exerciseId === id).delete();
  for (const id of withSets) await rebuildExercise(id);
  await db.weeklyReports.clear();
  return { exercises: withSets.length };
}
