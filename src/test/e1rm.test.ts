import { describe, expect, it } from 'vitest';
import { brzycki, epley, estimate1RM, rirFromRpe, rirHint, rpeFromRir } from '../domain/e1rm';
import { exerciseVolume, setVolume } from '../domain/volume';

describe('e1RM', () => {
  it('Epley and Brzycki match hand calculations', () => {
    expect(epley(100, 5)).toBeCloseTo(116.667, 3);
    expect(brzycki(100, 5)).toBeCloseTo(112.5, 3);
    expect(estimate1RM(190, 6)).toBeCloseTo(228, 6);
    expect(estimate1RM(100, 5, { formula: 'brzycki' })).toBeCloseTo(112.5, 3);
  });

  it('adds RIR to the reps for RPE sets', () => {
    expect(estimate1RM(100, 5, { rir: 2 })).toBeCloseTo(100 * (1 + 7 / 30), 6);
    expect(estimate1RM(100, 5, { rir: 0 })).toBeCloseTo(epley(100, 5), 6);
    expect(estimate1RM(100, 5, { rir: null })).toBeCloseTo(epley(100, 5), 6);
    expect(estimate1RM(100, 5, { rir: 2, formula: 'brzycki' })).toBeCloseTo((36 * 100) / 30, 6);
  });

  it('ignores unusable sets', () => {
    expect(estimate1RM(100, 13)).toBeNull();
    expect(estimate1RM(100, 12)).not.toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(100, 0)).toBeNull();
    expect(estimate1RM(100, 12, { rir: 30, formula: 'brzycki' })).toBeNull();
  });

  it('maps RPE and RIR', () => {
    expect(rirFromRpe(10)).toBe(0);
    expect(rirFromRpe(8)).toBe(2);
    expect(rirFromRpe(6)).toBe(4);
    expect(rirFromRpe(8.5)).toBe(2);
    expect(rpeFromRir(1)).toBe(9);
    expect(rpeFromRir(9)).toBe(6);
    expect(rirHint(10)).toBe('0 reps in reserve');
    expect(rirHint(9)).toBe('1 rep in reserve');
    expect(rirHint(6)).toBe('4 or more reps in reserve');
  });
});

describe('volume', () => {
  it('multiplies weight by reps and skips warm-ups', () => {
    expect(setVolume(100, 5)).toBe(500);
    expect(
      exerciseVolume([
        { weightKg: 40, reps: 5, setType: 'warmup' },
        { weightKg: 100, reps: 5, setType: 'working' },
        { weightKg: 80, reps: 8, setType: 'drop' },
        { weightKg: 60, reps: 10, setType: 'failure' },
      ]),
    ).toBe(500 + 640 + 600);
    expect(exerciseVolume([])).toBe(0);
  });
});
