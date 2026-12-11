import { describe, expect, it } from 'vitest';
import { displayWeight, formatWeight, kgToLb, lbToKg, toKg } from '../domain/units';

describe('units', () => {
  it('converts both ways', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
    expect(lbToKg(225)).toBeCloseTo(102.058, 3);
    expect(toKg(225, 'lb')).toBeCloseTo(102.058, 3);
    expect(toKg(100, 'kg')).toBe(100);
  });

  it('rounds lb to 0.5 and kg to 0.25 for display', () => {
    expect(displayWeight(100, 'lb')).toBe(220.5);
    expect(displayWeight(100.1, 'kg')).toBe(100);
    expect(displayWeight(100.13, 'kg')).toBe(100.25);
    expect(formatWeight(lbToKg(135), 'lb')).toBe('135 lb');
  });

  it('does not drift over 1000 random lb values', () => {
    for (let i = 0; i < 1000; i++) {
      const lb = Math.round(Math.random() * 1200) / 2; // 0 to 600 in 0.5 steps
      expect(displayWeight(lbToKg(lb), 'lb')).toBe(lb);
    }
  });

  it('does not drift over 1000 random kg values', () => {
    for (let i = 0; i < 1000; i++) {
      const kg = Math.round(Math.random() * 2000) / 4; // 0 to 500 in 0.25 steps
      expect(displayWeight(toKg(kg, 'kg'), 'kg')).toBe(kg);
    }
  });

  it('survives repeated kg to lb and back edits', () => {
    let kg = lbToKg(185);
    for (let i = 0; i < 50; i++) kg = lbToKg(displayWeight(kg, 'lb'));
    expect(displayWeight(kg, 'lb')).toBe(185);
  });
});
