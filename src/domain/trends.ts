import { addDays, differenceInCalendarDays, format, getDay, parseISO } from 'date-fns';
import { progressView } from '../config';
import { countsAsWorking } from './volume';
import type { SetType } from '../data/types';

export interface Dated {
  date: string; // yyyy-MM-dd
  value: number;
}

/** Mean of every entry within the trailing window (inclusive of the entry's own day). */
export function movingAverage(
  entries: Dated[],
  windowDays: number = progressView.movingAverageDays,
): Dated[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((e) => {
    const day = parseISO(e.date);
    const inWindow = sorted.filter((o) => {
      const d = differenceInCalendarDays(day, parseISO(o.date));
      return d >= 0 && d < windowDays;
    });
    const mean = inWindow.reduce((s, o) => s + o.value, 0) / inWindow.length;
    return { date: e.date, value: Math.round(mean * 100) / 100 };
  });
}

export interface SessionSet {
  workoutId: string;
  completedAt: string;
  setType: SetType;
  /** Effective load: bodyweight plus added weight for bodyweight lifts. */
  loadKg: number;
  addedKg: number;
  reps: number;
  rpe: number | null;
  e1rmKg: number | null;
  isPr: boolean;
}

export interface Session {
  workoutId: string;
  date: string;
  topLoadKg: number;
  topE1rmKg: number | null;
  volumeKg: number;
  sets: SessionSet[];
}

/** One row per workout for an exercise, newest first. Warm-ups are listed but do not count toward the totals. */
export function exerciseSessions(sets: SessionSet[]): Session[] {
  const byWorkout = new Map<string, SessionSet[]>();
  for (const s of sets) byWorkout.set(s.workoutId, [...(byWorkout.get(s.workoutId) ?? []), s]);
  const out: Session[] = [];
  for (const [workoutId, list] of byWorkout) {
    const ordered = [...list].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    const working = ordered.filter((s) => countsAsWorking(s.setType));
    if (working.length === 0) continue;
    const e1rms = working.map((s) => s.e1rmKg).filter((v): v is number => v !== null);
    out.push({
      workoutId,
      date: format(new Date(ordered[0].completedAt), 'yyyy-MM-dd'),
      topLoadKg: Math.max(...working.map((s) => s.loadKg)),
      topE1rmKg: e1rms.length ? Math.max(...e1rms) : null,
      volumeKg: working.reduce((v, s) => v + s.loadKg * s.reps, 0),
      sets: ordered,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.workoutId.localeCompare(a.workoutId));
}

/** Weeks of a month as rows of seven cells; null pads days outside the month. */
export function monthGrid(year: number, month: number, weekStartDay: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (getDay(first) - weekStartDay + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(addDays(first, d - 1));
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** Best load at exactly-or-more reps for 1..max, from rep records keyed by repCount. */
export function repTable(
  records: { repCount: number; valueKg: number }[],
  max: number = progressView.repTableMax,
): { reps: number; valueKg: number | null }[] {
  const by = new Map(records.map((r) => [r.repCount, r.valueKg]));
  return Array.from({ length: max }, (_, i) => ({ reps: i + 1, valueKg: by.get(i + 1) ?? null }));
}

/** Ordered weekday labels starting from the configured first day. */
export function weekdayLabels(weekStartDay: number): string[] {
  const base = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return Array.from({ length: 7 }, (_, i) => base[(weekStartDay + i) % 7]);
}
