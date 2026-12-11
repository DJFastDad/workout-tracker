import { addDays, addWeeks } from 'date-fns';
import { progressView } from '../config';
import { countMuscleSets, muscleChange } from './muscles';
import { weekKey, weekStartOf } from './weekly';
import { countsAsWorking } from './volume';
import type { SetType } from '../data/types';

export type Period = 'this' | 'last' | 'four';

export interface Range {
  from: Date; // inclusive
  to: Date; // exclusive
  /** Number of weeks covered; used to turn totals into a per-week average. */
  weeks: number;
}

/** The period asked for and the equally long period right before it. */
export function periodRanges(
  period: Period,
  now: Date,
  weekStartDay: number,
): { current: Range; previous: Range } {
  const thisWeek = weekStartOf(now, weekStartDay);
  const weeks = period === 'four' ? 4 : 1;
  const currentStart =
    period === 'last' ? addWeeks(thisWeek, -1) : addWeeks(thisWeek, period === 'four' ? -3 : 0);
  const currentEnd = period === 'last' ? thisWeek : addWeeks(thisWeek, 1);
  return {
    current: { from: currentStart, to: currentEnd, weeks },
    previous: { from: addWeeks(currentStart, -weeks), to: currentStart, weeks },
  };
}

export interface TrackerSet {
  completedAt: string;
  setType: SetType;
  primary: string[];
  secondary: string[];
}

const inRange = (iso: string, r: Range) => {
  const t = new Date(iso).getTime();
  return t >= r.from.getTime() && t < r.to.getTime();
};

/** Weekly hard sets per muscle (averaged over the weeks in the range) with the change against the previous range. */
export function muscleTable(
  sets: TrackerSet[],
  period: Period,
  now: Date,
  weekStartDay: number,
): {
  current: Record<string, number>;
  previous: Record<string, number>;
  change: Record<string, number>;
} {
  const { current, previous } = periodRanges(period, now, weekStartDay);
  const avg = (r: Range) =>
    Object.fromEntries(
      Object.entries(countMuscleSets(sets.filter((s) => inRange(s.completedAt, r)))).map(
        ([m, n]) => [m, Math.round((n / r.weeks) * 10) / 10],
      ),
    );
  const c = avg(current);
  const p = avg(previous);
  const change = Object.fromEntries(
    Object.entries(muscleChange(c, p)).map(([m, v]) => [m, Math.round(v * 10) / 10]),
  );
  return { current: c, previous: p, change };
}

export interface TrendWorkout {
  id: string;
  startedAt: string;
}
export interface TrendSet extends TrackerSet {
  workoutId: string;
  loadKg: number;
  reps: number;
  rpe: number | null;
}
export interface TrendWeek {
  weekStart: string;
  volumeKg: number;
  sessions: number;
  avgRpe: number | null;
  muscles: Record<string, number>;
}

/** One row per week for the last N weeks, oldest first. Warm-ups never count. */
export function trainingTrends(
  workouts: TrendWorkout[],
  sets: TrendSet[],
  now: Date,
  weekStartDay: number,
  weeks: number = progressView.trendWeeks,
): TrendWeek[] {
  const first = addWeeks(weekStartOf(now, weekStartDay), -(weeks - 1));
  const out: TrendWeek[] = [];
  for (let i = 0; i < weeks; i++) {
    const from = addWeeks(first, i);
    const range: Range = { from, to: addDays(from, 7), weeks: 1 };
    const key = weekKey(from, weekStartDay);
    const wk = workouts.filter((w) => inRange(w.startedAt, range));
    const ids = new Set(wk.map((w) => w.id));
    const ws = sets.filter((s) => ids.has(s.workoutId) && countsAsWorking(s.setType));
    const rpes = ws.map((s) => s.rpe).filter((v): v is number => v !== null);
    out.push({
      weekStart: key,
      volumeKg: ws.reduce((v, s) => v + s.loadKg * s.reps, 0),
      sessions: wk.length,
      avgRpe: rpes.length
        ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10
        : null,
      muscles: countMuscleSets(ws),
    });
  }
  return out;
}
