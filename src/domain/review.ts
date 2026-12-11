import { differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns';
import { share } from '../config';
import { countsAsWorking } from './volume';
import type { SetType } from '../data/types';

export interface ReviewSet {
  workoutId: string;
  exerciseId: string;
  completedAt: string;
  setType: SetType;
  /** Effective load in kg (bodyweight plus added weight for bodyweight lifts). */
  loadKg: number;
  reps: number;
  e1rmKg: number | null;
  isPr: boolean;
}

export interface ReviewWorkout {
  id: string;
  startedAt: string;
  endedAt: string | null;
}

export interface YearReview {
  year: number;
  workouts: number;
  sets: number;
  reps: number;
  volumeKg: number;
  hours: number;
  trainingDays: number;
  /** Longest run of consecutive calendar weeks with at least one workout. */
  longestWeekStreak: number;
  topLifts: { exerciseId: string; sets: number; volumeKg: number }[];
  biggestPrs: { exerciseId: string; e1rmKg: number; date: string }[];
  prCount: number;
}

const inYear = (iso: string, year: number): boolean => parseISO(iso).getFullYear() === year;

export function longestWeekStreak(days: string[], weekStartDay: number): number {
  const weeks = [
    ...new Set(
      days.map((d) =>
        format(
          startOfWeek(parseISO(d), { weekStartsOn: weekStartDay as 0 | 1 | 2 | 3 | 4 | 5 | 6 }),
          'yyyy-MM-dd',
        ),
      ),
    ),
  ].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const w of weeks) {
    const d = parseISO(w);
    run = prev && differenceInCalendarDays(d, prev) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function yearReview(
  workouts: ReviewWorkout[],
  sets: ReviewSet[],
  year: number,
  weekStartDay: number,
): YearReview {
  const done = workouts.filter((w) => w.endedAt !== null && inYear(w.startedAt, year));
  const ids = new Set(done.map((w) => w.id));
  const working = sets.filter(
    (s) => ids.has(s.workoutId) && inYear(s.completedAt, year) && countsAsWorking(s.setType),
  );
  const perLift = new Map<string, { sets: number; volumeKg: number }>();
  const best = new Map<string, { e1rmKg: number; date: string }>();
  let volume = 0;
  let reps = 0;
  for (const s of working) {
    volume += s.loadKg * s.reps;
    reps += s.reps;
    const l = perLift.get(s.exerciseId) ?? { sets: 0, volumeKg: 0 };
    l.sets += 1;
    l.volumeKg += s.loadKg * s.reps;
    perLift.set(s.exerciseId, l);
    if (s.e1rmKg !== null) {
      const b = best.get(s.exerciseId);
      if (!b || s.e1rmKg > b.e1rmKg)
        best.set(s.exerciseId, { e1rmKg: s.e1rmKg, date: s.completedAt });
    }
  }
  const hours = done.reduce(
    (t, w) =>
      t + Math.max(0, parseISO(w.endedAt as string).getTime() - parseISO(w.startedAt).getTime()),
    0,
  );
  const days = [...new Set(done.map((w) => w.startedAt.slice(0, 10)))];
  return {
    year,
    workouts: done.length,
    sets: working.length,
    reps,
    volumeKg: volume,
    hours: Math.round((hours / 3600000) * 10) / 10,
    trainingDays: days.length,
    longestWeekStreak: longestWeekStreak(days, weekStartDay),
    topLifts: [...perLift.entries()]
      .map(([exerciseId, v]) => ({ exerciseId, ...v }))
      .sort((a, b) => b.sets - a.sets || b.volumeKg - a.volumeKg)
      .slice(0, share.topLifts),
    biggestPrs: [...best.entries()]
      .map(([exerciseId, v]) => ({ exerciseId, ...v }))
      .sort((a, b) => b.e1rmKg - a.e1rmKg)
      .slice(0, share.biggestPrs),
    prCount: working.filter((s) => s.isPr).length,
  };
}

/** Years that have at least one finished workout, newest first. */
export function yearsWithWorkouts(workouts: ReviewWorkout[]): number[] {
  return [
    ...new Set(
      workouts.filter((w) => w.endedAt !== null).map((w) => parseISO(w.startedAt).getFullYear()),
    ),
  ].sort((a, b) => b - a);
}
