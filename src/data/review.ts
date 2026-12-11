import { db } from './db';
import { effectiveLoadKg, isDone } from './derived';
import { settingsRepo } from './repo';
import { yearReview, yearsWithWorkouts, type YearReview } from '../domain/review';

export interface ReviewData {
  years: number[];
  review: YearReview | null;
  names: Record<string, string>;
}

export async function getYearReview(year?: number): Promise<ReviewData> {
  const workouts = await db.workouts.toArray();
  const years = yearsWithWorkouts(workouts);
  const chosen = year ?? years[0];
  if (chosen === undefined) return { years, review: null, names: {} };
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const settings = await settingsRepo.get();
  const sets = (await db.loggedSets.filter(isDone).toArray()).flatMap((s) => {
    const ex = exercises.get(s.exerciseId);
    return ex
      ? [
          {
            workoutId: s.workoutId,
            exerciseId: s.exerciseId,
            completedAt: s.completedAt as string,
            setType: s.setType,
            loadKg: effectiveLoadKg(s, ex),
            reps: s.reps ?? 0,
            e1rmKg: s.e1rmKg ?? null,
            isPr: s.isPr,
          },
        ]
      : [];
  });
  return {
    years,
    review: yearReview(workouts, sets, chosen, settings.weekStartDay),
    names: Object.fromEntries([...exercises.values()].map((e) => [e.id, e.name])),
  };
}
