import type { LoadType, SetType } from '../data/types';

export interface SummarySet {
  setType: SetType;
  repsMin: number;
  repsMax: number;
  loadType: LoadType;
  loadValue: number | null;
  rpeTarget: number | null;
}

export const repText = (min: number, max: number): string =>
  min === max ? String(min) : `${min}-${max}`;

/** "4 x 6-8 at RPE 8" or "3 x 5 at 80%". Warm-up sets are left out. */
export function summarizeSets(sets: SummarySet[]): string {
  const working = sets.filter((s) => s.setType !== 'warmup');
  if (working.length === 0) return 'Warm-up only';
  const first = working[0];
  const same = working.every((s) => s.repsMin === first.repsMin && s.repsMax === first.repsMax);
  const reps = same
    ? repText(first.repsMin, first.repsMax)
    : working.map((s) => repText(s.repsMin, s.repsMax)).join(', ');
  const base = `${working.length} x ${reps}`;
  if (first.loadType === 'pct1rm' && first.loadValue !== null)
    return `${base} at ${first.loadValue}%`;
  if (first.loadType === 'rpe' && first.rpeTarget !== null)
    return `${base} at RPE ${first.rpeTarget}`;
  if (first.loadType === 'bodyweight') return `${base} bodyweight`;
  return base;
}

/** Seconds as m:ss. */
export function clock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const title = (id: string): string =>
  id.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
