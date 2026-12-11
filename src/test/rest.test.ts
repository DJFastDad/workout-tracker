import { describe, expect, it } from 'vitest';
import { adjustEnd, remainingSec } from '../domain/rest';

describe('rest timer math', () => {
  it('rounds up and never goes negative', () => {
    expect(remainingSec(10_500, 10_000)).toBe(1);
    expect(remainingSec(10_000, 10_000)).toBe(0);
    expect(remainingSec(9_000, 10_000)).toBe(0);
  });
  it('adjusts within bounds', () => {
    expect(adjustEnd(70_000, 15, 10_000)).toBe(85_000);
    expect(adjustEnd(20_000, -15, 10_000)).toBe(10_000);
    expect(adjustEnd(20_000, 5000, 10_000, 600)).toBe(610_000);
  });
});
