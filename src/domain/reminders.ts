import { differenceInCalendarDays } from 'date-fns';
import { defaults } from '../config';

/** True when there is data worth protecting and no backup in the last N days. */
export function backupDue(
  lastBackupAt: string | null,
  hasData: boolean,
  now: Date,
  days: number = defaults.backupReminderDays,
): boolean {
  if (!hasData) return false;
  if (!lastBackupAt) return true;
  return differenceInCalendarDays(now, new Date(lastBackupAt)) >= days;
}

/** "HH:mm" to minutes since midnight, or null when it is not a valid time. */
export function minutesOfDay(time: string | null): number | null {
  if (!time) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** The daily nudge shows once the chosen time has passed, on a day with a workout planned and none done yet. */
export function dailyDue(
  dailyTime: string | null,
  now: Date,
  trainedToday: boolean,
  hasPlanned: boolean,
): boolean {
  const at = minutesOfDay(dailyTime);
  if (at === null || trainedToday || !hasPlanned) return false;
  return now.getHours() * 60 + now.getMinutes() >= at;
}

/** The weekly preview shows on the first day of the week. */
export function weeklyDue(enabled: boolean, now: Date, weekStartDay: number): boolean {
  return enabled && now.getDay() === weekStartDay;
}
