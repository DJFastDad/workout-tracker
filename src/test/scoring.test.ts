import { describe, expect, it } from 'vitest';
import {
  ageFactor,
  levelName,
  liftScore,
  liftView,
  overallLevel,
  strengthScore,
  thresholds,
  type Profile,
  type Standards,
} from '../domain/scoring';
import standardsJson from '../seed/standards.json';

const standards = standardsJson as unknown as Standards;
const male: Profile = { sex: 'male', birthYear: 1996, bodyweightKg: 80, year: 2026 };
const squat = standards.lifts.squat;

describe('lift score', () => {
  it('hits the anchors exactly', () => {
    squat.forEach((t, i) => expect(liftScore(t, squat)).toBeCloseTo((i + 1) * 20, 9));
    expect(liftScore(0, squat)).toBe(0);
  });
  it('interpolates linearly between anchors', () => {
    expect(liftScore(1.0, squat)).toBeCloseTo(30, 9);
    expect(liftScore(0.375, squat)).toBeCloseTo(10, 9);
    expect(liftScore(2.625, squat)).toBeCloseTo(90, 9);
  });
  it('caps at 100', () => expect(liftScore(5, squat)).toBe(100));
  it('handles missing or negative input', () => {
    expect(liftScore(-1, squat)).toBe(0);
    expect(liftScore(NaN, squat)).toBe(0);
  });
});

describe('levels', () => {
  it('uses the highest threshold met', () => {
    expect(levelName(0.5, squat)).toBe('Beginner');
    expect(levelName(0.75, squat)).toBe('Novice');
    expect(levelName(1.3, squat)).toBe('Intermediate');
    expect(levelName(2.25, squat)).toBe('Elite');
    expect(levelName(4, squat)).toBe('Super Elite');
  });
  it('names the overall level from the score', () => {
    expect(overallLevel(10)).toBe('Beginner');
    expect(overallLevel(20)).toBe('Novice');
    expect(overallLevel(72)).toBe('Advanced');
    expect(overallLevel(100)).toBe('Super Elite');
  });
});

describe('factors', () => {
  it('applies the sex factor for women', () => {
    const female: Profile = { ...male, sex: 'female' };
    expect(thresholds('squat', standards, female)[0]).toBeCloseTo(0.6, 9);
    expect(thresholds('bench', standards, female)[1]).toBeCloseTo(0.45, 9);
    expect(thresholds('pull', standards, female)[2]).toBeCloseTo(0.7, 9);
    expect(thresholds('squat', standards, { ...male, sex: 'unspecified' })[0]).toBe(0.75);
  });
  it('applies the age factor above 39 with a floor of 0.7', () => {
    expect(ageFactor(39)).toBe(1);
    expect(ageFactor(null)).toBe(1);
    expect(ageFactor(49)).toBeCloseTo(0.9, 9);
    expect(ageFactor(80)).toBe(0.7);
    const older: Profile = { ...male, birthYear: 1976 }; // 50
    expect(thresholds('squat', standards, older)[0]).toBeCloseTo(0.75 * 0.89, 9);
  });
});

describe('lift view', () => {
  it('computes ratio, score, level and progress to the next level', () => {
    const v = liftView('squat', 100, standards, male);
    expect(v?.ratio).toBeCloseTo(1.25, 9);
    expect(v?.score).toBeCloseTo(40, 9);
    expect(v?.level).toBe('Intermediate');
    expect(v?.next?.name).toBe('Advanced');
    expect(v?.next?.progress).toBeCloseTo(0, 9);
    expect(liftView('squat', 120, standards, male)?.next?.progress).toBeCloseTo(0.5, 9);
  });
  it('has no next level at the top', () => {
    expect(liftView('squat', 300, standards, male)?.next).toBeNull();
  });
  it('needs a bodyweight and a lift value', () => {
    expect(liftView('squat', 100, standards, { ...male, bodyweightKg: null })).toBeNull();
    expect(liftView('squat', 0, standards, male)).toBeNull();
  });
});

describe('overall score', () => {
  it('averages the lifts that have data and says how many', () => {
    const s = strengthScore({ squat: 100, bench: 60 }, standards, male);
    // squat ratio 1.25 -> 40; bench ratio 0.75 -> 40
    expect(s?.overall).toBeCloseTo(40, 9);
    expect(s?.included).toBe(2);
    expect(s?.level).toBe('Intermediate');
  });
  it('flags the weakest lift for balance', () => {
    const s = strengthScore({ squat: 140, bench: 40 }, standards, male);
    expect(s?.weakest).toBe('bench');
  });
  it('works with one lift and has no weakest flag', () => {
    const s = strengthScore({ deadlift: 120 }, standards, male);
    expect(s?.included).toBe(1);
    expect(s?.weakest).toBeNull();
  });
  it('is null with no lifts or no bodyweight', () => {
    expect(strengthScore({}, standards, male)).toBeNull();
    expect(strengthScore({ squat: 100 }, standards, { ...male, bodyweightKg: null })).toBeNull();
  });
});
