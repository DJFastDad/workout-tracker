import { describe, expect, it } from 'vitest';
import {
  advancePosition,
  dropWeight,
  nextActiveSet,
  nextSetType,
  prefill,
  previousFor,
  rankAlternatives,
  setLabels,
  startsRest,
  summarizeWorkout,
  type CardSets,
  type ExerciseInfo,
} from '../domain/logger';
import { roundToLoadable } from '../domain/plates';
import { defaults } from '../config';

const plates = defaults.plateInventoryKg.map((weight) => ({ weight, count: null }));
const round = (w: number) => roundToLoadable(w, 20, plates);

describe('set types and labels', () => {
  it('cycles warm-up, working, drop, failure', () => {
    expect(nextSetType('warmup')).toBe('working');
    expect(nextSetType('working')).toBe('drop');
    expect(nextSetType('drop')).toBe('failure');
    expect(nextSetType('failure')).toBe('warmup');
  });
  it('labels W, numbers, D and F', () => {
    expect(
      setLabels(['warmup', 'warmup', 'working', 'working', 'drop', 'failure', 'working']),
    ).toEqual(['W', 'W', '1', '2', 'D', 'F', '3']);
    expect(setLabels([])).toEqual([]);
  });
});

describe('previous column', () => {
  const prev = [
    { setType: 'warmup' as const, weightKg: 60, reps: 5 },
    { setType: 'working' as const, weightKg: 100, reps: 6 },
    { setType: 'working' as const, weightKg: 100, reps: 5 },
  ];
  it('lines up warm-ups with warm-ups and working with working', () => {
    const types = ['warmup', 'working', 'working', 'working'] as const;
    expect(previousFor(prev, [...types], 0)).toEqual(prev[0]);
    expect(previousFor(prev, [...types], 1)).toEqual(prev[1]);
    expect(previousFor(prev, [...types], 2)).toEqual(prev[2]);
    expect(previousFor(prev, [...types], 3)).toBeNull();
  });
  it('is not thrown off by a warm-up added today', () => {
    expect(previousFor(prev.slice(1), ['warmup', 'working', 'working'], 1)).toEqual(prev[1]);
    expect(previousFor(prev.slice(1), ['warmup', 'working', 'working'], 0)).toBeNull();
  });
  it('is null with no history', () => {
    expect(previousFor([], ['working'], 0)).toBeNull();
  });
});

describe('prefill', () => {
  const base = { repsMin: 6, repsMax: 8, targetKg: null, previous: null, suggestion: null };
  it('uses the suggestion first, then the target, then the last session', () => {
    const previous = { setType: 'working' as const, weightKg: 90, reps: 7 };
    expect(
      prefill({ ...base, targetKg: 100, previous, suggestion: { weightKg: 105, reps: 6 } }),
    ).toEqual({ weightKg: 105, reps: 6 });
    expect(prefill({ ...base, targetKg: 100, previous })).toEqual({ weightKg: 100, reps: 7 });
    expect(prefill({ ...base, previous })).toEqual({ weightKg: 90, reps: 7 });
  });
  it('clamps reps into the target range', () => {
    expect(
      prefill({ ...base, previous: { setType: 'working', weightKg: 90, reps: 12 } }).reps,
    ).toBe(8);
    expect(prefill({ ...base, previous: { setType: 'working', weightKg: 90, reps: 3 } }).reps).toBe(
      6,
    );
    expect(
      prefill({
        ...base,
        repsMin: 5,
        repsMax: 5,
        previous: { setType: 'working', weightKg: 90, reps: 6 },
      }).reps,
    ).toBe(5);
  });
  it('starts blank with the lowest rep target on a first session', () => {
    expect(prefill(base)).toEqual({ weightKg: 0, reps: 6 });
    expect(prefill({ ...base, previous: { setType: 'working', weightKg: 90, reps: 0 } }).reps).toBe(
      6,
    );
  });
});

describe('drop sets', () => {
  it('takes 80 percent of the previous set, rounded loadable', () => {
    expect(dropWeight(100, round)).toBe(80);
    expect(dropWeight(102.5, round)).toBe(82.5);
    expect(dropWeight(100, round, 50)).toBe(50);
  });
});

describe('supersets', () => {
  const members = [
    { id: 'a', order: 0, supersetGroup: 1 },
    { id: 'b', order: 1, supersetGroup: 1 },
    { id: 'c', order: 2, supersetGroup: null },
  ];
  it('starts rest only after the last exercise of a round', () => {
    expect(startsRest(members, 'a')).toBe(false);
    expect(startsRest(members, 'b')).toBe(true);
    expect(startsRest(members, 'c')).toBe(true);
    expect(startsRest(members, 'missing')).toBe(true);
  });
  const cards = (): CardSets[] => [
    {
      id: 'a',
      order: 0,
      supersetGroup: 1,
      sets: [
        { id: 'a1', done: false },
        { id: 'a2', done: false },
      ],
    },
    {
      id: 'b',
      order: 1,
      supersetGroup: 1,
      sets: [
        { id: 'b1', done: false },
        { id: 'b2', done: false },
      ],
    },
    { id: 'c', order: 2, supersetGroup: null, sets: [{ id: 'c1', done: false }] },
  ];
  it('moves focus to the next exercise in the group, then wraps', () => {
    const c = cards();
    c[0].sets[0].done = true;
    expect(nextActiveSet(c, 'a1')).toBe('b1');
    c[1].sets[0].done = true;
    expect(nextActiveSet(c, 'b1')).toBe('a2');
  });
  it('moves within a plain exercise, then on to the next', () => {
    const c = cards();
    c[2].sets[0].done = true;
    expect(nextActiveSet(c, 'c1')).toBe('a1');
    const d = cards();
    d[0].sets.forEach((s) => (s.done = true));
    d[1].sets.forEach((s) => (s.done = true));
    expect(nextActiveSet(d, 'b2')).toBe('c1');
  });
  it('is null when everything is done or the set is unknown', () => {
    const c = cards();
    c.forEach((x) => x.sets.forEach((s) => (s.done = true)));
    expect(nextActiveSet(c, 'c1')).toBeNull();
    expect(nextActiveSet(c, 'nope')).toBeNull();
  });
  it('a group of one behaves like a plain exercise', () => {
    const c: CardSets[] = [
      {
        id: 'a',
        order: 0,
        supersetGroup: 5,
        sets: [
          { id: 'a1', done: true },
          { id: 'a2', done: false },
        ],
      },
    ];
    expect(nextActiveSet(c, 'a1')).toBe('a2');
  });
});

describe('swap alternatives', () => {
  const ex = (
    id: string,
    pattern: string,
    primary: string[],
    equipment: string,
    extra: Partial<ExerciseInfo> = {},
  ): ExerciseInfo => ({
    id,
    name: id,
    movementPattern: pattern,
    primaryMuscles: primary,
    equipment,
    ...extra,
  });
  const bench = ex('bench', 'horizontal_press', ['chest'], 'barbell');
  const all = [
    bench,
    ex('db-press', 'horizontal_press', ['chest'], 'dumbbell'),
    ex('machine-press', 'horizontal_press', ['chest'], 'machine'),
    ex('close-grip', 'horizontal_press', ['triceps', 'chest'], 'barbell'),
    ex('dip', 'horizontal_press', ['triceps'], 'bodyweight'),
    ex('row', 'horizontal_pull', ['lats'], 'barbell'),
    ex('old', 'horizontal_press', ['chest'], 'dumbbell', { archived: true }),
  ];
  it('keeps pattern and a shared primary muscle, drops the current and archived ones', () => {
    expect(rankAlternatives(bench, all, {}).map((e) => e.id)).toEqual([
      'close-grip',
      'db-press',
      'machine-press',
    ]);
  });
  it('puts equipment you have used first', () => {
    expect(rankAlternatives(bench, all, { machine: 9, dumbbell: 2 }).map((e) => e.id)).toEqual([
      'machine-press',
      'db-press',
      'close-grip',
    ]);
  });
});

describe('finish summary', () => {
  it('totals working sets only and counts muscles', () => {
    const s = summarizeWorkout(
      [
        {
          setType: 'warmup',
          weightKg: 40,
          reps: 5,
          isPr: false,
          primary: ['chest'],
          secondary: ['triceps'],
        },
        {
          setType: 'working',
          weightKg: 100,
          reps: 5,
          isPr: true,
          primary: ['chest'],
          secondary: ['triceps'],
        },
        {
          setType: 'drop',
          weightKg: 80,
          reps: 8,
          isPr: false,
          primary: ['chest'],
          secondary: ['triceps'],
        },
      ],
      '2026-01-01T10:00:00.000Z',
      '2026-01-01T10:47:20.000Z',
    );
    expect(s).toMatchObject({ durationMin: 47, sets: 2, volumeKg: 500 + 640, prs: 1 });
    expect(s.muscles).toEqual({ chest: 2, triceps: 1 });
  });
  it('handles an empty workout', () => {
    expect(summarizeWorkout([], '2026-01-01T10:00:00Z', '2026-01-01T10:00:00Z')).toEqual({
      durationMin: 0,
      sets: 0,
      volumeKg: 0,
      prs: 0,
      muscles: {},
    });
  });
});

describe('program position', () => {
  it('moves to the next day, week, then done', () => {
    expect(advancePosition({ week: 0, day: 0 }, 3, 8)).toEqual({ week: 0, day: 1, done: false });
    expect(advancePosition({ week: 0, day: 2 }, 3, 8)).toEqual({ week: 1, day: 0, done: false });
    expect(advancePosition({ week: 7, day: 1 }, 3, 8)).toEqual({ week: 7, day: 2, done: false });
    expect(advancePosition({ week: 7, day: 2 }, 3, 8)).toEqual({ week: 7, day: 2, done: true });
  });
});
