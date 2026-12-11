import { warmup as cfg } from '../config';

export interface WarmupSet {
  weight: number;
  reps: number;
}

export interface WarmupStep {
  pct: number;
  reps: number;
}

/**
 * Warm-up sets for a working weight, each rounded to something loadable.
 * Sets that round to the bar twice, or to the working weight, are dropped.
 */
export function warmupSets(
  working: number,
  round: (w: number) => number,
  bar: number,
  steps: WarmupStep[] = cfg.steps,
): WarmupSet[] {
  if (!(working > bar)) return [];
  const out: WarmupSet[] = [];
  for (const s of steps) {
    const weight = round((working * s.pct) / 100);
    if (weight >= working) continue;
    if (out.some((o) => o.weight === weight)) continue;
    out.push({ weight, reps: s.reps });
  }
  return out;
}
