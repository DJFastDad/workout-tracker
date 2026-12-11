import { describe, expect, it } from 'vitest';
import {
  hitTarget,
  missStreak,
  suggest,
  type PastSession,
  type ProgressionContext,
} from '../domain/progression';
import { roundToLoadable } from '../domain/plates';
import { defaults } from '../config';

const plates = defaults.plateInventoryKg.map((weight) => ({ weight, count: null }));
const round = (w: number) => roundToLoadable(w, 20, plates);
const session = (weight: number, reps: number[], rpe: number | null = null): PastSession => ({
  sets: reps.map((r) => ({ weightKg: weight, reps: r, rpe })),
});
const ctx = (over: Partial<ProgressionContext>): ProgressionContext => ({
  rule: { type: 'linear' },
  target: { sets: 3, repsMin: 5, repsMax: 5, rpe: null },
  history: [],
  lowerBody: false,
  round,
  ...over,
});

describe('progression helpers', () => {
  it('hitTarget needs enough sets at the top weight with enough reps', () => {
    expect(hitTarget(session(100, [5, 5, 5]), 3, 5)).toBe(true);
    expect(hitTarget(session(100, [5, 5, 4]), 3, 5)).toBe(false);
    expect(hitTarget(session(100, [5, 5]), 3, 5)).toBe(false);
    expect(
      hitTarget({ sets: [...session(60, [5]).sets, ...session(100, [5, 5, 5]).sets] }, 3, 5),
    ).toBe(true);
  });

  it('missStreak counts misses at the newest weight only', () => {
    expect(missStreak([], 3, 5)).toBe(0);
    expect(
      missStreak([session(100, [5, 4, 3]), session(100, [4, 4, 4]), session(100, [5, 5, 5])], 3, 5),
    ).toBe(2);
    expect(missStreak([session(100, [5, 5, 5]), session(100, [4, 4, 4])], 3, 5)).toBe(0);
    expect(missStreak([session(90, [4, 4, 4]), session(100, [4, 4, 4])], 3, 5)).toBe(1);
  });
});

describe('no history or no rule', () => {
  it('returns null on the first session', () => expect(suggest(ctx({}))).toBeNull());
  it('returns null when the rule is none', () => {
    expect(suggest(ctx({ rule: { type: 'none' }, history: [session(100, [5, 5, 5])] }))).toBeNull();
  });
  it('returns null for an empty past session', () => {
    expect(suggest(ctx({ history: [{ sets: [] }] }))).toBeNull();
  });
});

describe('linear', () => {
  it('adds the upper body increment after a hit', () => {
    const s = suggest(ctx({ history: [session(100, [5, 5, 5])] }));
    expect(s).toMatchObject({ weightKg: 102.5, reps: 5 });
    expect(s?.reason).toContain('hit 3 x 5');
  });
  it('adds the lower body increment', () => {
    expect(suggest(ctx({ lowerBody: true, history: [session(100, [5, 5, 5])] }))?.weightKg).toBe(
      105,
    );
  });
  it('uses a custom increment', () => {
    expect(
      suggest(ctx({ rule: { type: 'linear', incrementKg: 5 }, history: [session(100, [5, 5, 5])] }))
        ?.weightKg,
    ).toBe(105);
  });
  it('repeats the weight after a miss', () => {
    const s = suggest(ctx({ history: [session(100, [5, 5, 4])] }));
    expect(s?.weightKg).toBe(100);
    expect(s?.reason).toContain('missed');
  });
  it('rounds to loadable weights', () => {
    expect(
      suggest(ctx({ rule: { type: 'linear', incrementKg: 1 }, history: [session(100, [5, 5, 5])] }))
        ?.weightKg,
    ).toBe(100);
  });
  it('formats the change with a custom formatter', () => {
    const s = suggest(
      ctx({
        history: [session(100, [5, 5, 5])],
        fmtDelta: (kg) => `+${kg * 2} lb`,
        fmtSets: (a, b) => `${a}x${b}`,
      }),
    );
    expect(s?.reason).toBe('+5 lb: hit 3x5 last time');
  });
});

describe('double progression', () => {
  const rule = { type: 'double' as const, repMin: 8, repMax: 12 };
  const target = { sets: 3, repsMin: 8, repsMax: 12, rpe: null };
  it('adds weight and resets reps when every set hits the top', () => {
    expect(suggest(ctx({ rule, target, history: [session(40, [12, 12, 12])] }))).toMatchObject({
      weightKg: roundToLoadable(42.5, 20, plates),
      reps: 8,
    });
  });
  it('adds a rep to the lowest set otherwise', () => {
    const s = suggest(ctx({ rule, target, history: [session(40, [12, 10, 9])] }));
    expect(s).toMatchObject({ weightKg: 40, reps: 10 });
  });
  it('never exceeds the top or drops below the bottom of the range', () => {
    expect(suggest(ctx({ rule, target, history: [session(40, [12, 12, 11])] }))?.reps).toBe(12);
    expect(suggest(ctx({ rule, target, history: [session(40, [5, 5, 5])] }))?.reps).toBe(8);
  });
});

describe('missed-rep adjustment', () => {
  const rule = { type: 'missed' as const };
  it('progresses after a hit', () => {
    expect(suggest(ctx({ rule, history: [session(100, [5, 5, 5])] }))?.weightKg).toBe(102.5);
  });
  it('repeats after one miss', () => {
    expect(suggest(ctx({ rule, history: [session(100, [4, 4, 4])] }))?.weightKg).toBe(100);
  });
  it('repeats the weight after two misses in a row', () => {
    const s = suggest(ctx({ rule, history: [session(100, [4, 4, 4]), session(100, [5, 4, 4])] }));
    expect(s?.weightKg).toBe(100);
    expect(s?.reason).toContain('2 sessions');
  });
  it('drops 10 percent after three misses', () => {
    const h = [session(100, [4, 4, 4]), session(100, [4, 4, 4]), session(100, [3, 3, 3])];
    const s = suggest(ctx({ rule, history: h }));
    expect(s?.weightKg).toBe(roundToLoadable(90, 20, plates));
    expect(s?.reason).toContain('restart');
  });
  it('uses a custom deload percentage', () => {
    const h = [session(100, [4, 4, 4]), session(100, [4, 4, 4]), session(100, [3, 3, 3])];
    expect(suggest(ctx({ rule: { type: 'missed', deloadPct: 5 }, history: h }))?.weightKg).toBe(95);
  });
  it('restarts progression after the drop', () => {
    const h = [
      session(90, [5, 5, 5]),
      session(100, [4, 4, 4]),
      session(100, [4, 4, 4]),
      session(100, [3, 3, 3]),
    ];
    expect(suggest(ctx({ rule, history: h }))?.weightKg).toBe(92.5);
  });
});

describe('RPE based', () => {
  const rule = { type: 'rpe' as const };
  const target = { sets: 3, repsMin: 5, repsMax: 5, rpe: 8 };
  it('raises the weight when the last set was at least 1 below target', () => {
    expect(suggest(ctx({ rule, target, history: [session(100, [5, 5, 5], 7)] }))?.weightKg).toBe(
      102.5,
    );
  });
  it('lowers it when at least 1 above', () => {
    expect(suggest(ctx({ rule, target, history: [session(100, [5, 5, 5], 9)] }))?.weightKg).toBe(
      97.5,
    );
  });
  it('keeps it when close to target', () => {
    expect(suggest(ctx({ rule, target, history: [session(100, [5, 5, 5], 8.5)] }))?.weightKg).toBe(
      100,
    );
  });
  it('keeps it and says why when no RPE was logged', () => {
    const s = suggest(ctx({ rule, target, history: [session(100, [5, 5, 5], null)] }));
    expect(s?.weightKg).toBe(100);
    expect(s?.reason).toContain('no RPE');
    expect(
      suggest(
        ctx({ rule, target: { ...target, rpe: null }, history: [session(100, [5, 5, 5], 8)] }),
      )?.reason,
    ).toContain('no RPE');
  });
});
