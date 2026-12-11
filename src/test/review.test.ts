import { describe, expect, it } from 'vitest';
import { longestWeekStreak, yearReview, yearsWithWorkouts } from '../domain/review';

const w = (id: string, day: string, ended = true) => ({
  id,
  startedAt: `${day}T10:00:00.000Z`,
  endedAt: ended ? `${day}T11:00:00.000Z` : null,
});
const s = (workoutId: string, day: string, over = {}) => ({
  workoutId,
  exerciseId: 'a',
  completedAt: `${day}T10:30:00.000Z`,
  setType: 'working' as const,
  loadKg: 100,
  reps: 5,
  e1rmKg: 116.7,
  isPr: false,
  ...over,
});

describe('year in review', () => {
  it('totals only finished workouts in the year, ignores warm-ups', () => {
    const workouts = [
      w('1', '2025-03-03'),
      w('2', '2025-03-05'),
      w('3', '2024-12-30'),
      w('4', '2025-04-01', false),
    ];
    const sets = [
      s('1', '2025-03-03'),
      s('1', '2025-03-03', { setType: 'warmup' }),
      s('2', '2025-03-05', { exerciseId: 'b', loadKg: 50, reps: 10, e1rmKg: 66, isPr: true }),
      s('3', '2024-12-30'),
      s('4', '2025-04-01'),
    ];
    const r = yearReview(workouts, sets, 2025, 1);
    expect(r.workouts).toBe(2);
    expect(r.sets).toBe(2);
    expect(r.reps).toBe(15);
    expect(r.volumeKg).toBe(1000);
    expect(r.hours).toBe(2);
    expect(r.prCount).toBe(1);
    expect(r.topLifts.map((l) => l.exerciseId)).toEqual(['a', 'b']);
    expect(r.biggestPrs[0]).toMatchObject({ exerciseId: 'a', e1rmKg: 116.7 });
  });

  it('finds the longest run of consecutive weeks', () => {
    const days = [
      '2025-01-06',
      '2025-01-13',
      '2025-01-14',
      '2025-01-20',
      '2025-02-10',
      '2025-02-17',
    ];
    expect(longestWeekStreak(days, 1)).toBe(3);
    expect(longestWeekStreak([], 1)).toBe(0);
  });

  it('lists years newest first and handles an empty log', () => {
    expect(
      yearsWithWorkouts([w('1', '2024-05-01'), w('2', '2025-05-01'), w('3', '2026-01-01', false)]),
    ).toEqual([2025, 2024]);
    const r = yearReview([], [], 2025, 1);
    expect(r).toMatchObject({ workouts: 0, sets: 0, longestWeekStreak: 0, topLifts: [] });
  });
});

describe('year in review edge cases', () => {
  it('ignores sets without an e1RM when ranking records and keeps the larger one', () => {
    const workouts = [w('1', '2025-05-05')];
    const sets = [
      s('1', '2025-05-05', { e1rmKg: null }),
      s('1', '2025-05-05', { e1rmKg: 100 }),
      s('1', '2025-05-05', { e1rmKg: 90 }),
      s('1', '2025-05-05', { e1rmKg: 110 }),
    ];
    expect(yearReview(workouts, sets, 2025, 1).biggestPrs[0].e1rmKg).toBe(110);
  });
});
