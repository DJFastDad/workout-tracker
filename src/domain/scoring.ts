import { scoring as cfg } from '../config';
import type { Sex, StrengthLift } from '../data/types';

export const LIFTS: StrengthLift[] = ['squat', 'deadlift', 'bench', 'ohp', 'pull'];

export interface Standards {
  lifts: Record<StrengthLift, number[]>;
}

export interface Profile {
  sex: Sex;
  birthYear: number | null;
  bodyweightKg: number | null;
  /** Year used to work out age; injected so tests are stable. */
  year: number;
}

export function ageFactor(age: number | null): number {
  if (age === null || age <= cfg.ageFreeUntil) return 1;
  return Math.max(cfg.ageFloor, 1 - cfg.ageDropPerYear * (age - cfg.ageFreeUntil));
}

/** The five thresholds for a lift after sex and age adjustment. */
export function thresholds(lift: StrengthLift, standards: Standards, profile: Profile): number[] {
  const age = profile.birthYear ? profile.year - profile.birthYear : null;
  const factor = cfg.sexFactor[profile.sex][lift] * ageFactor(age);
  return standards.lifts[lift].map((t) => t * factor);
}

/** Maps a ratio onto 0..100 with linear steps between the anchors. */
export function liftScore(ratio: number, thr: number[]): number {
  if (!(ratio > 0)) return 0;
  const xs = [0, ...thr];
  const ys = [0, ...cfg.anchors];
  for (let i = 1; i < xs.length; i++) {
    if (ratio <= xs[i])
      return ys[i - 1] + ((ratio - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1]);
  }
  return 100;
}

/** Highest level whose threshold is met. */
export function levelName(ratio: number, thr: number[]): string {
  let name: string = cfg.belowNovice;
  thr.forEach((t, i) => {
    if (ratio >= t) name = cfg.levelNames[i];
  });
  return name;
}

export interface LiftView {
  lift: StrengthLift;
  e1rmKg: number;
  ratio: number;
  score: number;
  level: string;
  /** Next level name and how far toward it, 0 to 1; null at the top. */
  next: { name: string; progress: number } | null;
}

export function liftView(
  lift: StrengthLift,
  e1rmKg: number,
  standards: Standards,
  profile: Profile,
): LiftView | null {
  const bw = profile.bodyweightKg;
  if (!bw || bw <= 0 || !(e1rmKg > 0)) return null;
  const thr = thresholds(lift, standards, profile);
  const ratio = e1rmKg / bw;
  const idx = thr.filter((t) => ratio >= t).length;
  let next: LiftView['next'] = null;
  if (idx < thr.length) {
    const from = idx === 0 ? 0 : thr[idx - 1];
    next = {
      name: cfg.levelNames[idx],
      progress: Math.min(1, Math.max(0, (ratio - from) / (thr[idx] - from))),
    };
  }
  return { lift, e1rmKg, ratio, score: liftScore(ratio, thr), level: levelName(ratio, thr), next };
}

export interface StrengthScore {
  overall: number;
  level: string;
  included: number;
  lifts: LiftView[];
  /** The lowest scoring lift, flagged in the Balance view; null with fewer than two lifts. */
  weakest: StrengthLift | null;
}

/** e1RM per lift in kg; lifts without data are left out. */
export function strengthScore(
  best: Partial<Record<StrengthLift, number>>,
  standards: Standards,
  profile: Profile,
): StrengthScore | null {
  const lifts: LiftView[] = [];
  for (const lift of LIFTS) {
    const e = best[lift];
    if (e === undefined) continue;
    const v = liftView(lift, e, standards, profile);
    if (v) lifts.push(v);
  }
  if (lifts.length === 0) return null;
  const overall = lifts.reduce((s, l) => s + l.score, 0) / lifts.length;
  const level = overallLevel(overall);
  const weakest =
    lifts.length > 1 ? lifts.reduce((a, b) => (b.score < a.score ? b : a)).lift : null;
  return { overall, level, included: lifts.length, lifts, weakest };
}

/** Level name for an overall score using the same anchors as the lift scores. */
export function overallLevel(score: number): string {
  let name: string = cfg.belowNovice;
  cfg.anchors.forEach((a, i) => {
    if (score >= a) name = cfg.levelNames[i];
  });
  return name;
}
