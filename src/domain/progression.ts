import { progression as cfg } from '../config';
import type { ProgressionRule } from '../data/types';

export interface SessionSet {
  weightKg: number;
  reps: number;
  rpe: number | null;
}

/** Working sets from one past session of an exercise. */
export interface PastSession {
  sets: SessionSet[];
}

export interface Target {
  sets: number;
  repsMin: number;
  repsMax: number;
  rpe: number | null;
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  /** Why the weight changed, for display. */
  reason: string;
}

export interface ProgressionContext {
  rule: ProgressionRule;
  target: Target;
  /** Newest session first. */
  history: PastSession[];
  lowerBody: boolean;
  /** The user's own default step sizes in kg, when set. A rule's own increment still wins. */
  defaultIncrements?: { upperKg?: number | null; lowerKg?: number | null };
  round: (kg: number) => number;
  /** Formats a weight change for the reason text, for example "+5 lb". */
  fmtDelta?: (kg: number) => string;
  fmtSets?: (sets: number, reps: number) => string;
}

const topWeight = (s: PastSession): number => Math.max(...s.sets.map((x) => x.weightKg));

/** Sets done at the top weight. */
const topSets = (s: PastSession): SessionSet[] => s.sets.filter((x) => x.weightKg === topWeight(s));

function incrementFor(ctx: ProgressionContext): number {
  if (ctx.rule.incrementKg !== undefined) return ctx.rule.incrementKg;
  const own = ctx.lowerBody ? ctx.defaultIncrements?.lowerKg : ctx.defaultIncrements?.upperKg;
  if (own) return own;
  return ctx.lowerBody ? cfg.lowerIncrementKg : cfg.upperIncrementKg;
}

const defaultDelta = (kg: number): string => `${kg >= 0 ? '+' : ''}${kg} kg`;
const defaultSets = (sets: number, reps: number): string => `${sets} x ${reps}`;

/** True when the session reached the target sets and reps at its top weight. */
export function hitTarget(session: PastSession, sets: number, reps: number): boolean {
  const top = topSets(session);
  return top.length >= sets && top.every((s) => s.reps >= reps);
}

/** How many of the newest sessions missed the target, all at the newest session's top weight. */
export function missStreak(history: PastSession[], sets: number, reps: number): number {
  if (history.length === 0) return 0;
  const weight = topWeight(history[0]);
  let n = 0;
  for (const s of history) {
    if (topWeight(s) !== weight || hitTarget(s, sets, reps)) break;
    n++;
  }
  return n;
}

/** Returns null when there is no history (use the program's own target) or no rule. */
export function suggest(ctx: ProgressionContext): Suggestion | null {
  const { rule, target, history } = ctx;
  if (rule.type === 'none' || history.length === 0) return null;
  const last = history[0];
  if (last.sets.length === 0) return null;
  const weight = topWeight(last);
  const inc = incrementFor(ctx);
  const delta = ctx.fmtDelta ?? defaultDelta;
  const fmtSets = ctx.fmtSets ?? defaultSets;
  const hit = (reps: number) => hitTarget(last, target.sets, reps);

  switch (rule.type) {
    case 'linear': {
      const reps = target.repsMax;
      if (hit(reps)) {
        const next = ctx.round(weight + inc);
        return {
          weightKg: next,
          reps,
          reason: `${delta(next - weight)}: hit ${fmtSets(target.sets, reps)} last time`,
        };
      }
      return {
        weightKg: weight,
        reps,
        reason: `Same weight: missed ${fmtSets(target.sets, reps)} last time`,
      };
    }
    case 'double': {
      const min = rule.repMin ?? target.repsMin;
      const max = rule.repMax ?? target.repsMax;
      if (hit(max)) {
        const next = ctx.round(weight + inc);
        return {
          weightKg: next,
          reps: min,
          reason: `${delta(next - weight)}: every set reached ${max} reps`,
        };
      }
      const lowest = Math.min(...topSets(last).map((s) => s.reps));
      const reps = Math.min(max, Math.max(min, lowest + 1));
      return {
        weightKg: weight,
        reps,
        reason: `Same weight, aim for ${reps} reps: top of range is ${max}`,
      };
    }
    case 'missed': {
      const reps = target.repsMax;
      const streak = missStreak(history, target.sets, reps);
      if (streak >= cfg.dropAfterMisses) {
        const pct = rule.deloadPct ?? cfg.deloadPct;
        const next = ctx.round(weight * (1 - pct / 100));
        return {
          weightKg: next,
          reps,
          reason: `${delta(next - weight)}: missed ${streak} sessions in a row, restart lower`,
        };
      }
      if (streak >= cfg.repeatAfterMisses) {
        return {
          weightKg: weight,
          reps,
          reason: `Repeat weight: missed ${streak} sessions in a row`,
        };
      }
      if (streak === 1) {
        return {
          weightKg: weight,
          reps,
          reason: `Same weight: missed ${fmtSets(target.sets, reps)} last time`,
        };
      }
      const next = ctx.round(weight + inc);
      return {
        weightKg: next,
        reps,
        reason: `${delta(next - weight)}: hit ${fmtSets(target.sets, reps)} last time`,
      };
    }
    case 'rpe': {
      const reps = target.repsMax;
      const targetRpe = target.rpe;
      const lastSet = last.sets[last.sets.length - 1];
      if (targetRpe === null || lastSet.rpe === null) {
        return { weightKg: weight, reps, reason: 'Same weight: no RPE to compare with the target' };
      }
      const gap = targetRpe - lastSet.rpe;
      if (gap >= cfg.rpeTolerance) {
        const next = ctx.round(weight + inc);
        return {
          weightKg: next,
          reps,
          reason: `${delta(next - weight)}: last set was RPE ${lastSet.rpe}, target ${targetRpe}`,
        };
      }
      if (gap <= -cfg.rpeTolerance) {
        const next = ctx.round(weight - inc);
        return {
          weightKg: next,
          reps,
          reason: `${delta(next - weight)}: last set was RPE ${lastSet.rpe}, target ${targetRpe}`,
        };
      }
      return {
        weightKg: weight,
        reps,
        reason: `Same weight: RPE ${lastSet.rpe} is close to target ${targetRpe}`,
      };
    }
    default:
      return null;
  }
}
