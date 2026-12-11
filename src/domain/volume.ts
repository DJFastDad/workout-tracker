import type { SetType } from '../data/types';

export interface VolumeSet {
  weightKg: number;
  reps: number;
  setType: SetType;
}

/** Warm-up sets never count toward volume, PRs or muscle sets. */
export const countsAsWorking = (t: SetType): boolean => t !== 'warmup';

export const setVolume = (weightKg: number, reps: number): number => weightKg * reps;

export function exerciseVolume(sets: VolumeSet[]): number {
  return sets.reduce(
    (sum, s) => (countsAsWorking(s.setType) ? sum + setVolume(s.weightKg, s.reps) : sum),
    0,
  );
}
