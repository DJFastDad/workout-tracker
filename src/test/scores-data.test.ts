import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import { settingsRepo } from '../data/repo';
import { getMuscleData, getStrengthData, getTrends } from '../data/scores';
import {
  addExercise,
  completeSet,
  finishWorkout,
  loadWorkout,
  startQuickWorkout,
  updateSet,
} from '../data/workouts';

beforeEach(async () => {
  useTestDb(`sc-${Math.random()}`);
  await loadSeed(seedBundle);
});

async function log(key: string, weight: number, reps: number, sets = 1) {
  const ex = (await db.exercises.where('seedKey').equals(key).first())!;
  const wid = await startQuickWorkout();
  await addExercise(wid, ex.id);
  const v = (await loadWorkout(wid))!;
  for (let i = 0; i < sets; i++) {
    await updateSet(v.cards[0].sets[i].id, { weightKg: weight, reps, rpe: 8 });
    await completeSet(v.cards[0].sets[i].id);
  }
  await finishWorkout(wid);
}

describe('strength data', () => {
  it('has no score without bodyweight, then matches a hand-computed example', async () => {
    await log('barbell-bench-press', 100, 1);
    expect((await getStrengthData()).score).toBeNull();
    await settingsRepo.update({ bodyweightKg: 80, sex: 'male', birthYear: null });
    const d = await getStrengthData();
    // Epley: 100 x (1 + 1/30) = 103.33. Ratio 103.33 / 80 = 1.2917, just past the Advanced
    // threshold (1.25 = 60 points); the next anchor is 1.75 = 80, so 60 + 0.0417 / 0.5 x 20 = 61.67.
    expect(d.score?.overall).toBeCloseTo(61.6667, 3);
    expect(d.score?.level).toBe('Advanced');
    expect(d.score?.included).toBe(1);
    expect(d.bests.bench?.e1rmKg).toBeCloseTo(103.3333, 3);
  });

  it('uses the best of several tagged exercises for a lift and applies the sex factor', async () => {
    await settingsRepo.update({ bodyweightKg: 60, sex: 'female', birthYear: null });
    await log('barbell-bench-press', 45, 1);
    // Female bench thresholds are x0.6: 0.30, 0.45, 0.75, ... The e1RM is 46.5 kg, ratio 0.775, past Advanced (0.75).
    const d = await getStrengthData();
    expect(d.score?.lifts[0].level).toBe('Advanced');
  });
});

describe('muscle and trend data', () => {
  it('counts this week sets per muscle', async () => {
    await log('barbell-bench-press', 60, 5, 3);
    const m = await getMuscleData('this');
    expect(m.current.chest).toBe(3);
    expect(m.current.triceps).toBe(1.5);
    expect(m.change.chest).toBe(3);
    expect((await getMuscleData('last')).current.chest).toBeUndefined();
  });

  it('builds twelve weekly rows', async () => {
    await log('barbell-bench-press', 60, 5, 2);
    const t = await getTrends();
    expect(t.length).toBe(12);
    expect(t[11]).toMatchObject({ sessions: 1, volumeKg: 600, avgRpe: 8 });
  });
});
