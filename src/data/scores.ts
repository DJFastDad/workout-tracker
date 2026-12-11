import { db } from './db';
import { settingsRepo } from './repo';
import { effectiveLoadKg, isDone } from './derived';
import { strengthScore, type Standards, type StrengthScore } from '../domain/scoring';
import { muscleTable, trainingTrends, type Period, type TrendWeek } from '../domain/tracker';
import standardsJson from '../seed/standards.json';
import type { StrengthLift } from './types';

const standards = standardsJson as unknown as Standards;

export interface LiftBest {
  e1rmKg: number;
  at: string;
  exerciseName: string;
}

export interface StrengthData {
  score: StrengthScore | null;
  bests: Partial<Record<StrengthLift, LiftBest>>;
  bodyweightKg: number | null;
}

/** Best estimated 1RM for each of the five lifts, from the exercises tagged with that lift. */
export async function getStrengthData(now: Date = new Date()): Promise<StrengthData> {
  const settings = await settingsRepo.get();
  const tagged = (await db.exercises.toArray()).filter((e) => e.strengthLift);
  const byId = new Map(tagged.map((e) => [e.id, e]));
  const records = (await db.personalRecords.toArray()).filter(
    (r) => r.recordType === 'e1rm' && r.repCount === 0 && byId.has(r.exerciseId),
  );
  const bests: StrengthData['bests'] = {};
  for (const r of records) {
    const ex = byId.get(r.exerciseId)!;
    const lift = ex.strengthLift as StrengthLift;
    if (!bests[lift] || r.valueKg > (bests[lift] as LiftBest).e1rmKg)
      bests[lift] = { e1rmKg: r.valueKg, at: r.achievedAt, exerciseName: ex.name };
  }
  const flat = Object.fromEntries(
    Object.entries(bests).map(([k, v]) => [k, (v as LiftBest).e1rmKg]),
  ) as Partial<Record<StrengthLift, number>>;
  const score = strengthScore(flat, standards, {
    sex: settings.sex,
    birthYear: settings.birthYear,
    bodyweightKg: settings.bodyweightKg,
    year: now.getFullYear(),
  });
  return { score, bests, bodyweightKg: settings.bodyweightKg };
}

async function allDoneSets() {
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const sets = (await db.loggedSets.toArray()).filter(isDone);
  return { exercises, sets };
}

export async function getMuscleData(period: Period, now: Date = new Date()) {
  const settings = await settingsRepo.get();
  const { exercises, sets } = await allDoneSets();
  return muscleTable(
    sets.map((s) => ({
      completedAt: s.completedAt,
      setType: s.setType,
      primary: exercises.get(s.exerciseId)?.primaryMuscles ?? [],
      secondary: exercises.get(s.exerciseId)?.secondaryMuscles ?? [],
    })),
    period,
    now,
    settings.weekStartDay,
  );
}

export async function getTrends(now: Date = new Date()): Promise<TrendWeek[]> {
  const settings = await settingsRepo.get();
  const { exercises, sets } = await allDoneSets();
  const workouts = (
    await db.workouts.filter((w) => w.endedAt !== null && !w.deletedAt).toArray()
  ).map((w) => ({ id: w.id, startedAt: w.startedAt }));
  const ids = new Set(workouts.map((w) => w.id));
  return trainingTrends(
    workouts,
    sets
      .filter((s) => ids.has(s.workoutId))
      .map((s) => {
        const e = exercises.get(s.exerciseId);
        return {
          workoutId: s.workoutId,
          completedAt: s.completedAt,
          setType: s.setType,
          loadKg: effectiveLoadKg(s, e),
          reps: s.reps,
          rpe: s.rpe,
          primary: e?.primaryMuscles ?? [],
          secondary: e?.secondaryMuscles ?? [],
        };
      }),
    now,
    settings.weekStartDay,
  );
}
