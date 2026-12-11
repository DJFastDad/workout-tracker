import { describe, expect, it } from 'vitest';
import {
  buildWeekReport,
  currentStreak,
  dayKey,
  streakEndingAt,
  weekKey,
  weekStartOf,
  type ReportSet,
} from '../domain/weekly';
import { countMuscleSets } from '../domain/muscles';

const wk = (y: number, m: number, d: number, h = 10) => ({
  startedAt: new Date(y, m - 1, d, h).toISOString(),
  endedAt: new Date(y, m - 1, d, h + 1).toISOString(),
});

describe('weeks', () => {
  it('starts weeks on Monday by default and on Sunday when configured', () => {
    const wed = new Date(2026, 0, 7, 12); // Wednesday 7 Jan 2026
    expect(dayKey(weekStartOf(wed, 1))).toBe('2026-01-05');
    expect(dayKey(weekStartOf(wed, 0))).toBe('2026-01-04');
    expect(weekKey(new Date(2026, 0, 11, 23), 1)).toBe('2026-01-05'); // Sunday belongs to the Monday week
  });
});

describe('streak', () => {
  const ws = [wk(2026, 1, 5), wk(2026, 1, 14), wk(2026, 1, 21)]; // weeks of 5th, 12th, 19th
  it('counts consecutive weeks with a workout', () => {
    expect(streakEndingAt(ws, new Date(2026, 0, 22), 1)).toBe(3);
    expect(streakEndingAt(ws, new Date(2026, 0, 14), 1)).toBe(2);
  });
  it('a gap breaks it', () => {
    expect(streakEndingAt([wk(2026, 1, 5), wk(2026, 1, 21)], new Date(2026, 0, 22), 1)).toBe(1);
  });
  it('is zero for an empty week or no workouts', () => {
    expect(streakEndingAt(ws, new Date(2026, 0, 28), 1)).toBe(0);
    expect(streakEndingAt([], new Date(2026, 0, 28), 1)).toBe(0);
  });
  it('current streak does not break while this week is still empty', () => {
    expect(currentStreak(ws, new Date(2026, 0, 27), 1)).toBe(3);
    expect(currentStreak(ws, new Date(2026, 1, 10), 1)).toBe(0);
    expect(currentStreak(ws, new Date(2026, 0, 22), 1)).toBe(3);
  });
});

describe('weekly report', () => {
  const workouts = [
    { id: 'a', ...wk(2026, 1, 5) },
    { id: 'b', ...wk(2026, 1, 7) },
    { id: 'c', ...wk(2026, 1, 13) },
  ];
  const sets: ReportSet[] = [
    {
      workoutId: 'a',
      setType: 'working',
      weightKg: 100,
      reps: 5,
      isPr: true,
      primary: ['chest'],
      secondary: ['triceps'],
    },
    {
      workoutId: 'a',
      setType: 'warmup',
      weightKg: 40,
      reps: 5,
      isPr: false,
      primary: ['chest'],
      secondary: ['triceps'],
    },
    {
      workoutId: 'b',
      setType: 'working',
      weightKg: 50,
      reps: 10,
      isPr: false,
      primary: ['lats'],
      secondary: [],
    },
    {
      workoutId: 'c',
      setType: 'working',
      weightKg: 999,
      reps: 1,
      isPr: true,
      primary: ['quads'],
      secondary: [],
    },
  ];
  const counter = (ss: ReportSet[]) =>
    countMuscleSets(
      ss.map((s) => ({
        setType: s.setType as 'working',
        primary: s.primary,
        secondary: s.secondary,
      })),
    );
  it('summarises one week', () => {
    const r = buildWeekReport(new Date(2026, 0, 5), workouts, sets, workouts, 1, counter);
    expect(r.weekStart).toBe('2026-01-05');
    expect(r.workouts).toBe(2);
    expect(r.minutes).toBe(120);
    expect(r.volumeKg).toBe(1000);
    expect(r.prs).toBe(1);
    expect(r.muscles).toEqual({ chest: 1, triceps: 0.5, lats: 1 });
    expect(r.streakWeeks).toBe(1);
  });
  it('treats an unfinished workout as zero minutes and handles empty weeks', () => {
    const open = [{ id: 'x', startedAt: new Date(2026, 0, 5, 9).toISOString(), endedAt: null }];
    expect(buildWeekReport(new Date(2026, 0, 5), open, [], open, 1, counter).minutes).toBe(0);
    const empty = buildWeekReport(new Date(2026, 2, 2), workouts, sets, workouts, 1, counter);
    expect(empty).toMatchObject({ workouts: 0, volumeKg: 0, prs: 0, streakWeeks: 0 });
  });
});
