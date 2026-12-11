import { describe, expect, it } from 'vitest';
import { candidates, computeRecords, evaluateSet, type RecordSet } from '../domain/records';
import { bandStatus, countMuscleSets, muscleChange } from '../domain/muscles';

let n = 0;
const set = (over: Partial<RecordSet> & { weightKg: number; reps: number }): RecordSet => ({
  id: `s${++n}`,
  exerciseId: 'bench',
  rir: null,
  setType: 'working',
  completedAt: new Date(2026, 0, 1, 10, 0, n).toISOString(),
  ...over,
});
const get = (res: ReturnType<typeof computeRecords>, type: string, rep: number | null = null) =>
  res.records.find((r) => r.recordType === type && r.repCount === rep && r.exerciseId === 'bench');

describe('personal records', () => {
  it('does not flag the first set, only sets the baseline', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const r = computeRecords([a]);
    expect(r.prSetIds.size).toBe(0);
    expect(get(r, 'bestSet')?.valueKg).toBe(100);
    expect(get(r, 'repsAtN', 5)?.valueKg).toBe(100);
    expect(get(r, 'repsAtN', 6)).toBeUndefined();
  });

  it('flags a strictly better set and ignores ties', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const b = set({ weightKg: 100, reps: 5 });
    const c = set({ weightKg: 105, reps: 5 });
    const r = computeRecords([a, b, c]);
    expect([...r.prSetIds]).toEqual([c.id]);
    expect(get(r, 'bestSet')?.loggedSetId).toBe(c.id);
  });

  it('a 5-rep set also counts as the best weight for 1 to 5 reps', () => {
    const r = computeRecords([set({ weightKg: 100, reps: 5 })]);
    for (let i = 1; i <= 5; i++) expect(get(r, 'repsAtN', i)?.valueKg).toBe(100);
  });

  it('tracks e1RM, max set volume and best at reps', () => {
    const r = computeRecords([set({ weightKg: 100, reps: 5 }), set({ weightKg: 80, reps: 12 })]);
    expect(get(r, 'e1rm')?.valueKg).toBeCloseTo(116.667, 2);
    expect(get(r, 'maxSetVolume')?.valueKg).toBe(960);
    expect(get(r, 'repsAtN', 12)?.valueKg).toBe(80);
  });

  it('more reps at the same weight is a PR through volume and rep records', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const b = set({ weightKg: 100, reps: 6 });
    expect(computeRecords([a, b]).prSetIds.has(b.id)).toBe(true);
  });

  it('ignores warm-up sets and sets without weight or reps', () => {
    expect(candidates(set({ weightKg: 100, reps: 5, setType: 'warmup' }))).toEqual([]);
    expect(candidates(set({ weightKg: 0, reps: 5 }))).toEqual([]);
    expect(candidates(set({ weightKg: 100, reps: 0 }))).toEqual([]);
    expect(computeRecords([set({ weightKg: 100, reps: 5, setType: 'warmup' })]).records).toEqual(
      [],
    );
  });

  it('keeps exercises separate', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const b = set({ weightKg: 50, reps: 5, exerciseId: 'row' });
    const r = computeRecords([a, b]);
    expect(r.prSetIds.size).toBe(0);
    expect(r.records.filter((x) => x.exerciseId === 'row').length).toBeGreaterThan(0);
  });

  it('uses RIR in the e1RM record', () => {
    const r = computeRecords([set({ weightKg: 100, reps: 5, rir: 2 })]);
    expect(get(r, 'e1rm')?.valueKg).toBeCloseTo(100 * (1 + 7 / 30), 4);
  });

  it('rebuild after an edit moves the record', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const b = set({ weightKg: 110, reps: 5 });
    expect(get(computeRecords([a, b]), 'bestSet')?.loggedSetId).toBe(b.id);
    // Edit b down to 95: the record returns to a and b is no longer a PR.
    const edited = computeRecords([a, { ...b, weightKg: 95 }]);
    expect(get(edited, 'bestSet')?.loggedSetId).toBe(a.id);
    expect(edited.prSetIds.has(b.id)).toBe(false);
  });

  it('rebuild after a delete falls back to the earlier best', () => {
    const a = set({ weightKg: 100, reps: 5 });
    const b = set({ weightKg: 110, reps: 5 });
    const c = set({ weightKg: 105, reps: 5 });
    expect(computeRecords([a, b, c]).prSetIds.has(c.id)).toBe(false);
    const afterDelete = computeRecords([a, c]);
    expect(afterDelete.prSetIds.has(c.id)).toBe(true);
    expect(get(afterDelete, 'bestSet')?.valueKg).toBe(105);
  });

  it('orders by completion time, not array order', () => {
    const early = set({ weightKg: 100, reps: 5, completedAt: '2026-01-01T10:00:00.000Z' });
    const late = set({ weightKg: 110, reps: 5, completedAt: '2026-01-02T10:00:00.000Z' });
    const r = computeRecords([late, early]);
    expect([...r.prSetIds]).toEqual([late.id]);
  });

  it('evaluateSet reports what a new set beats', () => {
    const prior = [set({ weightKg: 100, reps: 5 })];
    const better = set({ weightKg: 105, reps: 5 });
    expect(evaluateSet(prior, better).map((c) => c.recordType)).toContain('bestSet');
    expect(evaluateSet(prior, set({ weightKg: 100, reps: 5 }))).toEqual([]);
    expect(evaluateSet([], better)).toEqual([]);
    expect(evaluateSet(prior, set({ weightKg: 200, reps: 5, setType: 'warmup' }))).toEqual([]);
  });
});

describe('muscle sets', () => {
  it('counts 1 for primary and 0.5 for secondary, skipping warm-ups', () => {
    const counts = countMuscleSets([
      { setType: 'working', primary: ['chest'], secondary: ['triceps', 'front_delts'] },
      { setType: 'working', primary: ['chest'], secondary: ['triceps', 'front_delts'] },
      { setType: 'warmup', primary: ['chest'], secondary: ['triceps'] },
      { setType: 'drop', primary: ['triceps'], secondary: [] },
    ]);
    expect(counts).toEqual({ chest: 2, triceps: 2, front_delts: 1 });
  });

  it('classifies the target band and computes change', () => {
    expect(bandStatus(9.5)).toBe('below');
    expect(bandStatus(10)).toBe('within');
    expect(bandStatus(20)).toBe('within');
    expect(bandStatus(20.5)).toBe('above');
    expect(muscleChange({ chest: 12, lats: 4 }, { chest: 8, abs: 3 })).toEqual({
      chest: 4,
      lats: 4,
      abs: -3,
    });
  });
});
