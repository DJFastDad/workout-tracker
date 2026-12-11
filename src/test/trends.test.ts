import { describe, expect, it } from 'vitest';
import {
  exerciseSessions,
  monthGrid,
  movingAverage,
  repTable,
  weekdayLabels,
} from '../domain/trends';

describe('movingAverage', () => {
  it('averages the trailing 7 calendar days', () => {
    const out = movingAverage([
      { date: '2026-03-01', value: 80 },
      { date: '2026-03-03', value: 82 },
      { date: '2026-03-10', value: 90 },
    ]);
    expect(out.map((o) => o.value)).toEqual([80, 81, 90]);
  });
  it('handles an unsorted single entry', () => {
    expect(movingAverage([{ date: '2026-01-01', value: 70 }])).toEqual([
      { date: '2026-01-01', value: 70 },
    ]);
    expect(movingAverage([])).toEqual([]);
  });
});

describe('exerciseSessions', () => {
  const set = (workoutId: string, at: string, over: object = {}) => ({
    workoutId,
    completedAt: at,
    setType: 'working' as const,
    loadKg: 100,
    addedKg: 100,
    reps: 5,
    rpe: null,
    e1rmKg: 116,
    isPr: false,
    ...over,
  });
  it('groups by workout, newest first, ignoring warm-ups in totals', () => {
    const out = exerciseSessions([
      set('a', '2026-03-01T10:00:00.000Z'),
      set('a', '2026-03-01T10:05:00.000Z', { loadKg: 110, e1rmKg: 128 }),
      set('a', '2026-03-01T09:55:00.000Z', { setType: 'warmup', loadKg: 60 }),
      set('b', '2026-03-08T10:00:00.000Z', { loadKg: 105, e1rmKg: null }),
    ]);
    expect(out.map((s) => s.workoutId)).toEqual(['b', 'a']);
    expect(out[1].topLoadKg).toBe(110);
    expect(out[1].volumeKg).toBe(100 * 5 + 110 * 5);
    expect(out[1].topE1rmKg).toBe(128);
    expect(out[0].topE1rmKg).toBeNull();
    expect(out[1].sets.length).toBe(3);
  });
  it('skips workouts with only warm-ups', () => {
    expect(exerciseSessions([set('a', '2026-03-01T10:00:00.000Z', { setType: 'warmup' })])).toEqual(
      [],
    );
  });
});

describe('monthGrid', () => {
  it('pads the first week by the weekday offset', () => {
    // March 2026 starts on a Sunday.
    const mon = monthGrid(2026, 2, 1);
    expect(mon[0].filter((c) => c === null).length).toBe(6);
    expect(mon[0][6]?.getDate()).toBe(1);
    const sun = monthGrid(2026, 2, 0);
    expect(sun[0][0]?.getDate()).toBe(1);
    expect(sun.flat().filter(Boolean).length).toBe(31);
    expect(sun.every((r) => r.length === 7)).toBe(true);
  });
  it('labels weekdays from the chosen start', () => {
    expect(weekdayLabels(1).join('')).toBe('MTWTFSS');
    expect(weekdayLabels(0).join('')).toBe('SMTWTFS');
  });
});

describe('repTable', () => {
  it('fills 1..12 with nulls where there is no record', () => {
    const t = repTable([{ repCount: 5, valueKg: 100 }]);
    expect(t.length).toBe(12);
    expect(t[4]).toEqual({ reps: 5, valueKg: 100 });
    expect(t[0].valueKg).toBeNull();
  });
});
