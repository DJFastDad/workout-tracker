import { restTimer } from '../config';

/** Whole seconds left, never negative. Uses an end timestamp so a backgrounded page stays accurate. */
export function remainingSec(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** Moves the end time by delta seconds, keeping the remaining time between 0 and the maximum. */
export function adjustEnd(
  endsAt: number,
  deltaSec: number,
  now: number,
  maxSec: number = restTimer.maxSec,
): number {
  const next = endsAt + deltaSec * 1000;
  return Math.min(now + maxSec * 1000, Math.max(now, next));
}
