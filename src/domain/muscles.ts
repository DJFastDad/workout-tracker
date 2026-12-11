import { muscleTracker as cfg } from '../config';
import type { SetType } from '../data/types';
import { countsAsWorking } from './volume';

export interface MuscleSet {
  setType: SetType;
  primary: string[];
  secondary: string[];
}

/** Hard sets per muscle: 1.0 for each primary muscle, 0.5 for each secondary. Warm-ups are ignored. */
export function countMuscleSets(sets: MuscleSet[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sets) {
    if (!countsAsWorking(s.setType)) continue;
    for (const m of s.primary) out[m] = (out[m] ?? 0) + cfg.primaryWeight;
    for (const m of s.secondary) out[m] = (out[m] ?? 0) + cfg.secondaryWeight;
  }
  return out;
}

export type BandStatus = 'below' | 'within' | 'above';

export function bandStatus(sets: number, min = cfg.bandMin, max = cfg.bandMax): BandStatus {
  if (sets < min) return 'below';
  if (sets > max) return 'above';
  return 'within';
}

/** Change against the previous period for each muscle that appears in either. */
export function muscleChange(
  current: Record<string, number>,
  previous: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of new Set([...Object.keys(current), ...Object.keys(previous)])) {
    out[m] = (current[m] ?? 0) - (previous[m] ?? 0);
  }
  return out;
}
