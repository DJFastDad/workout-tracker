import { describe, expect, it } from 'vitest';
import { backupDue, dailyDue, minutesOfDay, weeklyDue } from '../domain/reminders';

const at = (h: number, m = 0, day = 11) => new Date(2026, 11, day, h, m);

describe('reminders', () => {
  it('backup: only with data, and after the interval', () => {
    expect(backupDue(null, false, at(9))).toBe(false);
    expect(backupDue(null, true, at(9))).toBe(true);
    expect(backupDue(new Date(2026, 11, 1).toISOString(), true, at(9))).toBe(false); // 10 days
    expect(backupDue(new Date(2026, 10, 27).toISOString(), true, at(9))).toBe(true); // 14 days
    expect(backupDue(new Date(2026, 10, 27).toISOString(), true, at(9), 30)).toBe(false);
  });

  it('parses reminder times', () => {
    expect(minutesOfDay('07:30')).toBe(450);
    expect(minutesOfDay('24:00')).toBeNull();
    expect(minutesOfDay('7:30')).toBeNull();
    expect(minutesOfDay(null)).toBeNull();
  });

  it('daily: after the time, planned, not yet trained', () => {
    expect(dailyDue('18:00', at(17, 59), false, true)).toBe(false);
    expect(dailyDue('18:00', at(18, 0), false, true)).toBe(true);
    expect(dailyDue('18:00', at(19), true, true)).toBe(false);
    expect(dailyDue('18:00', at(19), false, false)).toBe(false);
    expect(dailyDue(null, at(19), false, true)).toBe(false);
  });

  it('weekly: only on the first day of the week and when enabled', () => {
    // 2026-12-14 is a Monday, 2026-12-11 a Friday.
    expect(weeklyDue(true, at(9, 0, 14), 1)).toBe(true);
    expect(weeklyDue(true, at(9, 0, 11), 1)).toBe(false);
    expect(weeklyDue(false, at(9, 0, 14), 1)).toBe(false);
    expect(weeklyDue(true, at(9, 0, 13), 0)).toBe(true);
  });
});
