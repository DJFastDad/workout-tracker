import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import { settingsRepo } from '../data/repo';
import {
  deleteBodyweight,
  getExerciseDetail,
  getWeeklyReport,
  listBodyMetrics,
  listPerformedExercises,
  recentPrs,
  saveBodyweight,
  workoutsByDay,
} from '../data/progress';
import {
  addExercise,
  completeSet,
  deleteSet,
  finishWorkout,
  loadWorkout,
  startQuickWorkout,
  updateSet,
} from '../data/workouts';

beforeEach(async () => {
  useTestDb(`pg-${Math.random()}`);
  await loadSeed(seedBundle);
});

const bench = async () =>
  (await db.exercises.where('seedKey').equals('barbell-bench-press').first())!;

async function logBench(weights: number[]) {
  const wid = await startQuickWorkout();
  await addExercise(wid, (await bench()).id);
  const v = (await loadWorkout(wid))!;
  for (const [i, w] of weights.entries()) {
    const s = v.cards[0].sets[i];
    await updateSet(s.id, { weightKg: w, reps: 5 });
    await completeSet(s.id);
  }
  await finishWorkout(wid);
  return wid;
}

describe('exercise detail and PR board', () => {
  it('builds sessions, records and the rep table from logged sets', async () => {
    await logBench([60, 70]);
    const d = (await getExerciseDetail((await bench()).id))!;
    expect(d.sessions.length).toBe(1);
    expect(d.sessions[0].topLoadKg).toBe(70);
    expect(d.repTable[4].valueKg).toBe(70); // 5 reps
    expect(d.repTable[0].valueKg).toBe(70); // at least 1 rep
    expect(d.records.some((r) => r.recordType === 'bestSet' && r.valueKg === 70)).toBe(true);
    const prs = await recentPrs();
    expect(prs.length).toBe(1);
    expect(prs[0].loadKg).toBe(70);
    expect((await listPerformedExercises()).map((x) => x.exercise.seedKey)).toEqual([
      'barbell-bench-press',
    ]);
  });

  it('editing or deleting a set updates records', async () => {
    const wid = await logBench([60, 70]);
    const v = (await loadWorkout(wid))!;
    const top = v.cards[0].sets[1];
    await updateSet(top.id, { weightKg: 65 });
    let d = (await getExerciseDetail((await bench()).id))!;
    expect(d.sessions[0].topLoadKg).toBe(65);
    expect(d.records.find((r) => r.recordType === 'bestSet')!.valueKg).toBe(65);
    await deleteSet(top.id);
    d = (await getExerciseDetail((await bench()).id))!;
    expect(d.sessions[0].topLoadKg).toBe(60);
    expect(await recentPrs()).toEqual([]); // the only set left is the baseline
  });
});

describe('weekly report', () => {
  it('counts the week and is recomputed after a change', async () => {
    await logBench([60, 70]);
    const r = await getWeeklyReport(new Date());
    expect(r.workouts).toBe(1);
    expect(r.volumeKg).toBe(60 * 5 + 70 * 5);
    expect(r.prs).toBe(1);
    expect(r.streakWeeks).toBe(1);
    expect(r.muscles.chest).toBe(2);
    expect(await db.weeklyReports.count()).toBe(1);
    // cached copy is returned without recomputing
    expect(await getWeeklyReport(new Date())).toEqual(r);
    // a later edit clears the cache
    const sets = await db.loggedSets.toArray();
    await updateSet(sets.find((s) => s.weightKg === 70)!.id, { weightKg: 80 });
    expect(await db.weeklyReports.count()).toBe(0);
    expect((await getWeeklyReport(new Date())).volumeKg).toBe(60 * 5 + 80 * 5);
  });

  it('is empty for a week with nothing logged', async () => {
    const r = await getWeeklyReport(new Date(2020, 0, 6));
    expect(r.workouts).toBe(0);
    expect(r.streakWeeks).toBe(0);
  });
});

describe('calendar and bodyweight', () => {
  it('lists finished workouts by day', async () => {
    await logBench([60]);
    const now = new Date();
    const days = await workoutsByDay(now.getFullYear(), now.getMonth());
    expect(Object.values(days).flat().length).toBe(1);
  });

  it('keeps one entry per day, validates, and syncs the profile bodyweight', async () => {
    await saveBodyweight('2026-03-01', 80);
    await saveBodyweight('2026-03-01', 81);
    await saveBodyweight('2026-03-05', 79.5);
    expect((await listBodyMetrics()).map((m) => m.bodyweightKg)).toEqual([81, 79.5]);
    expect((await settingsRepo.get()).bodyweightKg).toBe(79.5);
    await expect(saveBodyweight('2026-03-06', 0)).rejects.toThrow();
    const latest = (await listBodyMetrics())[1];
    await deleteBodyweight(latest.id);
    expect((await settingsRepo.get()).bodyweightKg).toBe(81);
  });
});
