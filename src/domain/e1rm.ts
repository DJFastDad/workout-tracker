import { e1rm as cfg } from '../config';

export const epley = (weight: number, reps: number): number => weight * (1 + reps / 30);
export const brzycki = (weight: number, reps: number): number => (36 * weight) / (37 - reps);

export interface E1rmOptions {
  rir?: number | null;
  formula?: 'epley' | 'brzycki';
  maxReps?: number;
}

/**
 * Estimated one-rep max. Returns null when the set cannot be used:
 * no weight, no reps, or more than maxReps reps. With an RIR the effective
 * reps are reps + RIR.
 */
export function estimate1RM(weight: number, reps: number, opts: E1rmOptions = {}): number | null {
  const maxReps = opts.maxReps ?? cfg.maxReps;
  if (!(weight > 0) || !(reps >= 1) || reps > maxReps) return null;
  const effective = reps + (opts.rir && opts.rir > 0 ? opts.rir : 0);
  const formula = opts.formula ?? cfg.formula;
  if (formula === 'brzycki') return effective >= 37 ? null : brzycki(weight, effective);
  return epley(weight, effective);
}

/** RPE 10 = 0 RIR, 9 = 1, 8 = 2, 7 = 3, 6 = 4 or more. */
export function rirFromRpe(rpe: number): number {
  return Math.max(0, Math.round(10 - rpe));
}

export function rpeFromRir(rir: number): number {
  return Math.min(10, Math.max(6, 10 - rir));
}

export const RPE_VALUES: number[] = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

export function rirHint(rpe: number): string {
  if (rpe <= 6) return '4 or more reps in reserve';
  const rir = 10 - rpe;
  return `${rir} rep${rir === 1 ? '' : 's'} in reserve`;
}
