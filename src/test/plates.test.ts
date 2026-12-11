import { describe, expect, it } from 'vitest';
import {
  loadableTotals,
  percentLoad,
  plates,
  roundToIncrement,
  roundToLoadable,
  type Plate,
} from '../domain/plates';
import { warmupSets } from '../domain/warmup';
import { defaults, KG_PER_LB } from '../config';

const kgPlates: Plate[] = defaults.plateInventoryKg.map((weight) => ({ weight, count: null }));
const lbPlates: Plate[] = defaults.plateInventoryLb.map((weight) => ({ weight, count: null }));

describe('plate calculator', () => {
  it('solves the spec example: 225 lb on a 45 lb bar is 45 + 45 per side', () => {
    const r = plates(225, 45, lbPlates);
    expect(r.exact).toBe(true);
    expect(r.perSide).toEqual([45, 45]);
    expect(r.total).toBe(225);
  });

  it('solves a kg target', () => {
    const r = plates(100, 20, kgPlates);
    expect(r.perSide).toEqual([25, 15]);
    const r2 = plates(62.5, 20, kgPlates);
    expect(r2.perSide).toEqual([20, 1.25]);
  });

  it('handles the empty bar and targets below the bar', () => {
    expect(plates(20, 20, kgPlates)).toMatchObject({ perSide: [], exact: true });
    const low = plates(10, 20, kgPlates);
    expect(low.exact).toBe(false);
    expect(low.above).toBe(20);
  });

  it('reports the nearest loadable weights for an impossible target', () => {
    const r = plates(101, 20, kgPlates);
    expect(r.exact).toBe(false);
    expect(r.below).toBe(100);
    expect(r.above).toBe(102.5);
    expect(r.total).toBe(100);
  });

  it('respects a limited inventory', () => {
    const limited: Plate[] = [
      { weight: 20, count: 1 },
      { weight: 10, count: 1 },
    ];
    expect(plates(100, 20, limited).exact).toBe(false);
    const r = plates(100, 20, limited);
    expect(r.below).toBe(80);
    expect(r.above).toBeNull();
    expect(plates(80, 20, limited).perSide).toEqual([20, 10]);
    // Only one 20 is owned, so 40 per side cannot be built.
    expect(plates(100, 20, [{ weight: 20, count: 1 }]).exact).toBe(false);
  });

  it('backtracks when greedy fails', () => {
    const odd: Plate[] = [
      { weight: 25, count: 1 },
      { weight: 20, count: 1 },
      { weight: 15, count: 1 },
    ];
    const r = plates(20 + 2 * 35, 20, odd); // 35 per side = 20 + 15, greedy would take 25 first
    expect(r.exact).toBe(true);
    expect(r.perSide.sort()).toEqual([15, 20]);
  });

  it('stays fast on large impossible targets', () => {
    const t = Date.now();
    plates(400.3, 20, kgPlates);
    expect(Date.now() - t).toBeLessThan(500);
  });

  it('lists loadable totals', () => {
    const totals = loadableTotals(20, kgPlates, 60);
    expect(totals[0]).toBe(20);
    expect(totals).toContain(22.5);
    expect(totals).not.toContain(21);
  });

  it('lb inventory works through kg conversion', () => {
    const r = plates(
      135 * KG_PER_LB,
      45 * KG_PER_LB,
      lbPlates.map((p) => ({ ...p, weight: p.weight * KG_PER_LB })),
    );
    expect(r.exact).toBe(true);
    expect(r.perSide.length).toBe(1);
  });
});

describe('roundToLoadable', () => {
  it('rounds to the nearest buildable weight, ties up', () => {
    expect(roundToLoadable(61, 20, kgPlates)).toBe(60);
    expect(roundToLoadable(101.25, 20, kgPlates)).toBe(102.5);
    expect(roundToLoadable(100, 20, kgPlates)).toBe(100);
    expect(roundToLoadable(15, 20, kgPlates)).toBe(20);
  });

  it('uses limited inventory', () => {
    const limited: Plate[] = [{ weight: 20, count: 1 }];
    expect(roundToLoadable(95, 20, limited)).toBe(60);
  });

  it('rounds to a plain increment', () => {
    expect(roundToIncrement(23.9, 2.5)).toBe(25);
    expect(roundToIncrement(21.2, 2.5)).toBe(20);
  });
});

describe('percent-of-max loads', () => {
  const round = (w: number) => roundToLoadable(w, 20, kgPlates);
  it('computes and rounds', () => {
    expect(percentLoad(80, 150, round)).toBe(120);
    expect(percentLoad(72.5, 140, round)).toBe(102.5);
    expect(percentLoad(100, 140, round)).toBe(140);
  });
});

describe('warm-up generator', () => {
  const round = (w: number) => roundToLoadable(w, 20, kgPlates);
  it('uses 40, 60, 80 percent for 5, 3, 2 reps', () => {
    expect(warmupSets(100, round, 20)).toEqual([
      { weight: 40, reps: 5 },
      { weight: 60, reps: 3 },
      { weight: 80, reps: 2 },
    ]);
  });
  it('drops duplicates and sets at or above the working weight', () => {
    expect(warmupSets(30, round, 20)).toEqual([
      { weight: 20, reps: 5 },
      { weight: 25, reps: 2 },
    ]);
    expect(warmupSets(20, round, 20)).toEqual([]);
    expect(warmupSets(25, round, 20, [{ pct: 100, reps: 1 }])).toEqual([]);
  });
});
