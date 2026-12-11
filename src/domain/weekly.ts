import { addWeeks, format, startOfWeek } from 'date-fns';
import type { SetType } from '../data/types';

export const weekStartOf = (date: Date, weekStartDay: number): Date =>
  startOfWeek(date, { weekStartsOn: weekStartDay as 0 | 1 | 2 | 3 | 4 | 5 | 6 });

/** Local calendar date, used as the week key. */
export const dayKey = (date: Date): string => format(date, 'yyyy-MM-dd');

export const weekKey = (date: Date, weekStartDay: number): string =>
  dayKey(weekStartOf(date, weekStartDay));

export interface WorkoutSummary {
  startedAt: string;
  endedAt: string | null;
}

/** Consecutive weeks, ending at endWeek, that contain at least one workout. */
export function streakEndingAt(
  workouts: WorkoutSummary[],
  endWeek: Date,
  weekStartDay: number,
): number {
  const weeks = new Set(workouts.map((w) => weekKey(new Date(w.startedAt), weekStartDay)));
  let streak = 0;
  let cursor = weekStartOf(endWeek, weekStartDay);
  while (weeks.has(dayKey(cursor))) {
    streak++;
    cursor = addWeeks(cursor, -1);
  }
  return streak;
}

/**
 * Current streak. An empty current week does not break it until the week is over,
 * so the count starts from last week in that case.
 */
export function currentStreak(workouts: WorkoutSummary[], now: Date, weekStartDay: number): number {
  const thisWeek = streakEndingAt(workouts, now, weekStartDay);
  if (thisWeek > 0) return thisWeek;
  return streakEndingAt(workouts, addWeeks(now, -1), weekStartDay);
}

export interface ReportWorkout extends WorkoutSummary {
  id: string;
}

export interface ReportSet {
  workoutId: string;
  setType: SetType;
  weightKg: number;
  reps: number;
  isPr: boolean;
  primary: string[];
  secondary: string[];
}

export interface WeekReport {
  weekStart: string;
  workouts: number;
  minutes: number;
  volumeKg: number;
  prs: number;
  muscles: Record<string, number>;
  streakWeeks: number;
}

export function buildWeekReport(
  weekStart: Date,
  workouts: ReportWorkout[],
  sets: ReportSet[],
  allWorkouts: WorkoutSummary[],
  weekStartDay: number,
  muscleCounter: (sets: ReportSet[]) => Record<string, number>,
): WeekReport {
  const key = weekKey(weekStart, weekStartDay);
  const inWeek = workouts.filter((w) => weekKey(new Date(w.startedAt), weekStartDay) === key);
  const ids = new Set(inWeek.map((w) => w.id));
  const weekSets = sets.filter((s) => ids.has(s.workoutId));
  const working = weekSets.filter((s) => s.setType !== 'warmup');
  const minutes = inWeek.reduce((sum, w) => {
    if (!w.endedAt) return sum;
    return (
      sum + Math.max(0, (new Date(w.endedAt).getTime() - new Date(w.startedAt).getTime()) / 60000)
    );
  }, 0);
  return {
    weekStart: key,
    workouts: inWeek.length,
    minutes: Math.round(minutes),
    volumeKg: working.reduce((sum, s) => sum + s.weightKg * s.reps, 0),
    prs: weekSets.filter((s) => s.isPr).length,
    muscles: muscleCounter(weekSets),
    streakWeeks: streakEndingAt(allWorkouts, weekStart, weekStartDay),
  };
}
