import { describe, expect, it } from 'vitest';
import { muscleTable, periodRanges, trainingTrends } from '../domain/tracker';

// Wednesday 2026-03-11; weeks start Monday.
const now = new Date(2026, 2, 11, 12, 0, 0);
const at = (d: number, h = 10) => new Date(2026, 2, d, h).toISOString();
const chest = { primary: ['chest'], secondary: ['triceps'] };

describe('periodRanges', () => {
  it('builds this, last and four-week ranges with the matching previous range', () => {
    const t = periodRanges('this', now, 1);
    expect(t.current.from).toEqual(new Date(2026, 2, 9));
    expect(t.current.to).toEqual(new Date(2026, 2, 16));
    expect(t.previous.from).toEqual(new Date(2026, 2, 2));
    const l = periodRanges('last', now, 1);
    expect(l.current.from).toEqual(new Date(2026, 2, 2));
    expect(l.current.to).toEqual(new Date(2026, 2, 9));
    const f = periodRanges('four', now, 1);
    expect(f.current.from).toEqual(new Date(2026, 1, 16));
    expect(f.current.weeks).toBe(4);
    expect(f.previous.from).toEqual(new Date(2026, 1, 16 - 28));
  });
});

describe('muscleTable', () => {
  const sets = [
    { completedAt: at(10), setType: 'working' as const, ...chest },
    { completedAt: at(10, 11), setType: 'working' as const, ...chest },
    { completedAt: at(10, 12), setType: 'warmup' as const, ...chest },
    { completedAt: at(3), setType: 'working' as const, ...chest },
  ];
  it('counts primary 1 and secondary 0.5, ignores warm-ups, and compares to the week before', () => {
    const t = muscleTable(sets, 'this', now, 1);
    expect(t.current).toEqual({ chest: 2, triceps: 1 });
    expect(t.previous).toEqual({ chest: 1, triceps: 0.5 });
    expect(t.change).toEqual({ chest: 1, triceps: 0.5 });
  });
  it('averages per week over four weeks', () => {
    const t = muscleTable(sets, 'four', now, 1);
    expect(t.current.chest).toBe(0.8); // 3 sets / 4 weeks = 0.75, rounded to 1 dp
  });
});

describe('trainingTrends', () => {
  it('returns one row per week, oldest first, with volume, sessions, rpe and muscles', () => {
    const rows = trainingTrends(
      [
        { id: 'a', startedAt: at(10) },
        { id: 'b', startedAt: at(3) },
      ],
      [
        {
          workoutId: 'a',
          completedAt: at(10),
          setType: 'working',
          loadKg: 100,
          reps: 5,
          rpe: 8,
          ...chest,
        },
        {
          workoutId: 'a',
          completedAt: at(10),
          setType: 'working',
          loadKg: 100,
          reps: 5,
          rpe: 9,
          ...chest,
        },
        {
          workoutId: 'a',
          completedAt: at(10),
          setType: 'warmup',
          loadKg: 40,
          reps: 5,
          rpe: null,
          ...chest,
        },
        {
          workoutId: 'b',
          completedAt: at(3),
          setType: 'working',
          loadKg: 90,
          reps: 5,
          rpe: null,
          ...chest,
        },
      ],
      now,
      1,
      3,
    );
    expect(rows.length).toBe(3);
    expect(rows.map((r) => r.weekStart)).toEqual(['2026-02-23', '2026-03-02', '2026-03-09']);
    expect(rows[2]).toMatchObject({ volumeKg: 1000, sessions: 1, avgRpe: 8.5 });
    expect(rows[2].muscles.chest).toBe(2);
    expect(rows[1]).toMatchObject({ volumeKg: 450, sessions: 1, avgRpe: null });
    expect(rows[0]).toMatchObject({ volumeKg: 0, sessions: 0, avgRpe: null });
  });
});
