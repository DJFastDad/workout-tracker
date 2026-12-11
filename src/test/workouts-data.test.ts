import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import { startNextCycle, startProgram } from '../data/programs';
import { rebuildDerivedData, rebuildExercise } from '../data/derived';
import {
  addExercise,
  addWarmups,
  setAutoProgression,
  resetToLastSession,
  addSet,
  completeSet,
  deleteSet,
  discardWorkout,
  finishWorkout,
  loadWorkout,
  makeSuperset,
  normalizeGroups,
  startQuickWorkout,
  startWorkoutFromProgram,
  swapExercise,
  uncompleteSet,
  updateSet,
  WorkoutError,
} from '../data/workouts';

const ex = async (key: string) => (await db.exercises.where('seedKey').equals(key).first())!;
const title = async (t: string) =>
  (await db.programs
    .where('title')
    .equals(t)
    .filter((p) => !p.runCopyOf)
    .first())!;

beforeEach(async () => {
  useTestDb(`wk-${Math.random()}`);
  await loadSeed(seedBundle);
});

async function startRun(name = 'Upper Lower Strength') {
  const p = await title(name);
  const tms: Record<string, number> = {};
  for (const key of [
    'back-squat',
    'barbell-bench-press',
    'conventional-deadlift',
    'standing-overhead-press',
    'barbell-row',
  ])
    tms[(await ex(key)).id] = 100;
  const upId = await startProgram(p.id, tms);
  const wid = await startWorkoutFromProgram(upId);
  return { upId, wid };
}

describe('starting workouts', () => {
  it('creates planned sets from the program day and is idempotent', async () => {
    const { upId, wid } = await startRun();
    expect(await startWorkoutFromProgram(upId)).toBe(wid);
    const v = (await loadWorkout(wid))!;
    expect(v.cards.length).toBeGreaterThan(2);
    expect(
      v.cards.every((c) => c.sets.length > 0 && c.sets.every((s) => s.completedAt === null)),
    ).toBe(true);
    // percent-of-max sets get a loadable weight
    expect(v.cards[0].sets.some((s) => s.weightKg > 0)).toBe(true);
  });

  it('refuses a second open workout and returns the existing one', async () => {
    const q = await startQuickWorkout();
    expect(await startQuickWorkout()).toBe(q);
  });
});

describe('logging', () => {
  it('blocks zero weight, completes sets, flags a PR and rebuilds', async () => {
    const wid = await startQuickWorkout();
    const bench = await ex('barbell-bench-press');
    const weId = await addExercise(wid, bench.id);
    let v = (await loadWorkout(wid))!;
    const first = v.cards[0].sets[0];
    await expect(completeSet(first.id)).rejects.toBeInstanceOf(WorkoutError);
    await updateSet(first.id, { weightKg: 60, reps: 8 });
    const r1 = await completeSet(first.id);
    expect(r1.set.completedAt).not.toBeNull();
    expect(r1.set.e1rmKg).toBeGreaterThan(60);
    expect(r1.prs).toEqual([]); // baseline, not a PR
    await updateSet(v.cards[0].sets[1].id, { weightKg: 65, reps: 8 });
    const r2 = await completeSet(v.cards[0].sets[1].id);
    expect(r2.set.isPr).toBe(true);
    expect(r2.prs.length).toBeGreaterThan(0);
    expect(weId).toBeTruthy();
    // undo removes the PR
    await uncompleteSet(r2.set.id);
    expect((await db.loggedSets.get(r2.set.id))!.isPr).toBe(false);
    v = (await loadWorkout(wid))!;
    expect(v.cards[0].sets[1].completedAt).toBeNull();
  });

  it('propagates a weight change to later planned sets with the old weight', async () => {
    const wid = await startQuickWorkout();
    await addExercise(wid, (await ex('barbell-bench-press')).id);
    const v = (await loadWorkout(wid))!;
    const [a, b, c] = v.cards[0].sets;
    await updateSet(a.id, { weightKg: 50 });
    await updateSet(a.id, { weightKg: 55 });
    const after = (await loadWorkout(wid))!.cards[0].sets;
    expect(after.map((s) => s.weightKg)).toEqual([55, 55, 55]);
    expect(b.id && c.id).toBeTruthy();
  });

  it('adds a drop set at a fraction of the previous set and deletes with reindex', async () => {
    const wid = await startQuickWorkout();
    await addExercise(wid, (await ex('barbell-bench-press')).id);
    let v = (await loadWorkout(wid))!;
    await updateSet(v.cards[0].sets[2].id, { weightKg: 100 });
    const drop = await addSet(v.cards[0].we.id, true);
    expect(drop.setType).toBe('drop');
    expect(drop.weightKg).toBe(80);
    await deleteSet(v.cards[0].sets[0].id);
    v = (await loadWorkout(wid))!;
    expect(v.cards[0].sets.map((s) => s.setIndex)).toEqual([0, 1, 2]);
  });
});

describe('derived data', () => {
  it('rebuild matches incremental results', async () => {
    const wid = await startQuickWorkout();
    const bench = await ex('barbell-bench-press');
    await addExercise(wid, bench.id);
    const v = (await loadWorkout(wid))!;
    for (const [i, s] of v.cards[0].sets.entries()) {
      await updateSet(s.id, { weightKg: 60 + i * 5, reps: 5 });
      await completeSet(s.id);
    }
    const before = (await db.personalRecords.toArray())
      .map((r) => [r.recordType, r.repCount, r.valueKg])
      .sort();
    const flagged = (await db.loggedSets.filter((s) => s.isPr).toArray()).length;
    await db.personalRecords.clear();
    await rebuildDerivedData();
    const after = (await db.personalRecords.toArray())
      .map((r) => [r.recordType, r.repCount, r.valueKg])
      .sort();
    expect(after).toEqual(before);
    expect((await db.loggedSets.filter((s) => s.isPr).toArray()).length).toBe(flagged);
    await rebuildExercise(bench.id);
  });

  it('uses bodyweight plus added weight for pull-ups', async () => {
    await db.settings.put({
      ...(await (await import('../data/repo')).settingsRepo.get()),
      bodyweightKg: 80,
    });
    const pull = await db.exercises.filter((e) => e.equipment === 'bodyweight').first();
    expect(pull).toBeTruthy();
    const wid = await startQuickWorkout();
    await addExercise(wid, pull!.id);
    const v = (await loadWorkout(wid))!;
    await updateSet(v.cards[0].sets[0].id, { weightKg: 0, reps: 8 });
    const r = await completeSet(v.cards[0].sets[0].id);
    expect(r.set.bodyweightKg).toBe(80);
    expect(r.set.e1rmKg).toBeGreaterThan(80);
  });
});

describe('finishing', () => {
  it('discards an empty workout', async () => {
    const wid = await startQuickWorkout();
    await addExercise(wid, (await ex('barbell-bench-press')).id);
    const r = await finishWorkout(wid);
    expect(r.discarded).toBe(true);
    expect(await db.workouts.count()).toBe(0);
  });

  it('drops incomplete sets and advances the program', async () => {
    const { upId, wid } = await startRun();
    let v = (await loadWorkout(wid))!;
    const s = v.cards[0].sets.find((x) => x.setType !== 'warmup')!;
    await updateSet(s.id, { weightKg: 60, reps: 5 });
    await completeSet(s.id);
    const r = await finishWorkout(wid);
    expect(r.discarded).toBe(false);
    v = (await loadWorkout(wid))!;
    expect(v.cards.length).toBe(1);
    expect(v.cards[0].sets.length).toBe(1);
    expect(v.workout.endedAt).not.toBeNull();
    const up = (await db.userPrograms.get(upId))!;
    expect([up.currentWeek, up.currentDay]).toEqual([0, 1]);
  });

  it('marks the program done after the last day', async () => {
    const { upId } = await startRun();
    const up = (await db.userPrograms.get(upId))!;
    const prog = (await db.programs.get(up.programId))!;
    await db.userPrograms.update(upId, {
      currentWeek: prog.weeks - 1,
      currentDay: prog.daysPerWeek - 1,
    });
    await db.workouts.clear();
    const wid = await startWorkoutFromProgram(upId);
    const v = (await loadWorkout(wid))!;
    const s = v.cards[0].sets.find((x) => x.setType !== 'warmup')!;
    await updateSet(s.id, { weightKg: 40, reps: 5 });
    await completeSet(s.id);
    const r = await finishWorkout(wid);
    expect(r.programDone).toBe(true);
    expect((await db.userPrograms.get(upId))!.status).toBe('done');
  });

  it('discarding removes records created by the workout', async () => {
    const wid = await startQuickWorkout();
    const bench = await ex('barbell-bench-press');
    await addExercise(wid, bench.id);
    const v = (await loadWorkout(wid))!;
    await updateSet(v.cards[0].sets[0].id, { weightKg: 60, reps: 5 });
    await completeSet(v.cards[0].sets[0].id);
    expect(await db.personalRecords.count()).toBeGreaterThan(0);
    await discardWorkout(wid);
    expect(await db.personalRecords.count()).toBe(0);
  });
});

describe('swap and supersets', () => {
  it('swaps in place when nothing is done, and splits when something is', async () => {
    const wid = await startQuickWorkout();
    const bench = await ex('barbell-bench-press');
    const db1 = await ex('dumbbell-bench-press');
    const weId = await addExercise(wid, bench.id);
    await swapExercise(weId, db1.id);
    let v = (await loadWorkout(wid))!;
    expect(v.cards.length).toBe(1);
    expect(v.cards[0].exercise.id).toBe(db1.id);
    expect(v.cards[0].we.swappedFromExerciseId).toBe(bench.id);

    await updateSet(v.cards[0].sets[0].id, { weightKg: 30, reps: 8 });
    await completeSet(v.cards[0].sets[0].id);
    await swapExercise(weId, bench.id);
    v = (await loadWorkout(wid))!;
    expect(v.cards.length).toBe(2);
    expect(v.cards[0].sets.filter((s) => s.completedAt).length).toBe(1);
    expect(v.cards[1].exercise.id).toBe(bench.id);
    expect(v.cards[1].sets.every((s) => s.completedAt === null)).toBe(true);
  });

  it('future scope edits the run copy only, never the original', async () => {
    const { wid } = await startRun();
    const v = (await loadWorkout(wid))!;
    const card = v.cards[0];
    const original = await title('Upper Lower Strength');
    const origDays = await db.programDays.where('programId').equals(original.id).toArray();
    const origPes = await db.programExercises
      .where('programDayId')
      .anyOf(origDays.map((d) => d.id))
      .toArray();
    const alt = await ex('dumbbell-bench-press');
    await swapExercise(card.we.id, alt.id, 'future');
    const origAfter = await db.programExercises
      .where('programDayId')
      .anyOf(origDays.map((d) => d.id))
      .toArray();
    const key = (l: typeof origPes) => l.map((p) => `${p.id}:${p.exerciseId}`).sort();
    expect(key(origAfter)).toEqual(key(origPes));
    const swapped = await db.programExercises.filter((p) => p.exerciseId === alt.id).count();
    expect(swapped).toBeGreaterThan(1);
  });

  it('normalises superset groups', () => {
    const out = normalizeGroups([
      { order: 0, supersetGroup: 5 },
      { order: 1, supersetGroup: 5 },
      { order: 2, supersetGroup: 9 },
      { order: 3, supersetGroup: null },
    ]);
    expect(out.map((o) => o.supersetGroup)).toEqual([1, 1, null, null]);
  });

  it('pairs an exercise with the next one', async () => {
    const wid = await startQuickWorkout();
    const a = await addExercise(wid, (await ex('barbell-bench-press')).id);
    await addExercise(wid, (await ex('barbell-row')).id);
    await makeSuperset(a);
    const v = (await loadWorkout(wid))!;
    expect(v.cards.map((c) => c.we.supersetGroup)).toEqual([1, 1]);
  });
});

describe('next cycle', () => {
  it('raises training maxes by the configured bump and starts a fresh run', async () => {
    const { upId } = await startRun();
    const squat = await ex('back-squat');
    const bench = await ex('barbell-bench-press');
    await db.userPrograms.update(upId, { status: 'done' });
    const next = await startNextCycle(upId);
    const up = (await db.userPrograms.get(next))!;
    expect(up.trainingMaxes[squat.id]).toBe(105);
    expect(up.trainingMaxes[bench.id]).toBe(102.5);
    expect([up.currentWeek, up.currentDay, up.status]).toEqual([0, 0, 'active']);
  });
});

describe('warm-ups', () => {
  it('adds loadable warm-up sets above the first working set, once', async () => {
    const wid = await startQuickWorkout();
    await addExercise(wid, (await ex('barbell-bench-press')).id);
    let v = (await loadWorkout(wid))!;
    await expect(addWarmups(v.cards[0].we.id)).rejects.toBeInstanceOf(WorkoutError); // no weight yet
    await updateSet(v.cards[0].sets[0].id, { weightKg: 100, reps: 5 });
    const n = await addWarmups(v.cards[0].we.id);
    expect(n).toBe(3);
    v = (await loadWorkout(wid))!;
    const sets = v.cards[0].sets;
    expect(sets.map((s) => s.setType).slice(0, 4)).toEqual([
      'warmup',
      'warmup',
      'warmup',
      'working',
    ]);
    expect(sets.map((s) => s.setIndex)).toEqual(sets.map((_, i) => i));
    expect(sets.slice(0, 3).map((s) => s.weightKg)).toEqual([40, 60, 80]);
    await expect(addWarmups(v.cards[0].we.id)).rejects.toBeInstanceOf(WorkoutError);
  });
});

describe('auto progression', () => {
  async function squatDayRun() {
    const p = await title('Full Body Linear (Beginner)');
    const squat = await ex('back-squat');
    const upId = await startProgram(p.id, {});
    const wid = await startWorkoutFromProgram(upId);
    return { upId, wid, squat };
  }

  it('suggests more weight after a hit session, explains why, and the override is one tap', async () => {
    const { upId, wid, squat } = await squatDayRun();
    let v = (await loadWorkout(wid))!;
    const card = v.cards.find((c) => c.exercise.id === squat.id)!;
    expect(card.we.progressionNote).toBeNull(); // first session: no history
    for (const s of card.sets) {
      await updateSet(s.id, { weightKg: 100, reps: 5 });
      await completeSet(s.id);
    }
    await finishWorkout(wid);
    // Jump to the next planned day that also has a squat.
    const up = (await db.userPrograms.get(upId))!;
    const days = (await db.programDays.where('programId').equals(up.programId).toArray()).filter(
      (d) => d.weekIndex === 0 && d.dayIndex > 0,
    );
    let found: string | null = null;
    for (const d of days) {
      await db.userPrograms.update(upId, { currentWeek: 0, currentDay: d.dayIndex });
      const id = await startWorkoutFromProgram(upId);
      const view = (await loadWorkout(id))!;
      if (view.cards.some((c) => c.exercise.id === squat.id)) {
        found = id;
        break;
      }
      await db.loggedSets.where('workoutId').equals(id).delete();
      await db.workoutExercises.where('workoutId').equals(id).delete();
      await db.workouts.delete(id);
    }
    expect(found).not.toBeNull();
    v = (await loadWorkout(found!))!;
    const next = v.cards.find((c) => c.exercise.id === squat.id)!;
    expect(next.sets[0].weightKg).toBe(105);
    expect(next.we.progressionNote).toMatch(/^\+5 kg: hit 3 x 5/);
    await resetToLastSession(next.we.id);
    v = (await loadWorkout(found!))!;
    const after = v.cards.find((c) => c.exercise.id === squat.id)!;
    expect(after.sets.map((s) => s.weightKg)).toEqual([100, 100, 100]);
    expect(after.we.progressionNote).toBeNull();
  });

  it('can be switched off for a run', async () => {
    const { upId } = await squatDayRun();
    await setAutoProgression(upId, false);
    expect((await db.userPrograms.get(upId))!.autoProgression).toBe(false);
  });
});
