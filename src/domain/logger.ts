import { dropSet } from '../config';
import type { SetType } from '../data/types';
import { countMuscleSets } from './muscles';
import { countsAsWorking } from './volume';

export const SET_TYPE_CYCLE: SetType[] = ['warmup', 'working', 'drop', 'failure'];

export const nextSetType = (t: SetType): SetType =>
  SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(t) + 1) % SET_TYPE_CYCLE.length];

/** Row labels: W for warm-up, D for drop, F for failure, and a running number for working sets. */
export function setLabels(types: SetType[]): string[] {
  let n = 0;
  return types.map((t) => {
    if (t === 'warmup') return 'W';
    if (t === 'drop') return 'D';
    if (t === 'failure') return 'F';
    n += 1;
    return String(n);
  });
}

export interface PrevSet {
  setType: SetType;
  weightKg: number;
  reps: number;
}

/**
 * The set from the last session that lines up with row `index`: warm-ups match warm-ups
 * and everything else matches everything else, in order.
 */
export function previousFor(prev: PrevSet[], types: SetType[], index: number): PrevSet | null {
  const isWarm = types[index] === 'warmup';
  const ordinal = types.slice(0, index).filter((t) => (t === 'warmup') === isWarm).length;
  const pool = prev.filter((p) => (p.setType === 'warmup') === isWarm);
  return pool[ordinal] ?? null;
}

export interface PrefillInput {
  repsMin: number;
  repsMax: number;
  /** Weight the program asks for (absolute or percent of training max), or null. */
  targetKg: number | null;
  previous: PrevSet | null;
  /** Result of auto progression for this exercise, when it is on. */
  suggestion: { weightKg: number; reps: number } | null;
}

/**
 * What a new set row starts with. Auto progression wins, then the program's own target,
 * then the last session. Reps stay inside the target range.
 */
export function prefill(i: PrefillInput): { weightKg: number; reps: number } {
  const clamp = (r: number) => Math.min(i.repsMax, Math.max(i.repsMin, r));
  const weightKg = i.suggestion?.weightKg ?? i.targetKg ?? i.previous?.weightKg ?? 0;
  const reps = i.suggestion
    ? i.suggestion.reps
    : i.previous && i.previous.reps > 0
      ? clamp(i.previous.reps)
      : i.repsMin;
  return { weightKg, reps };
}

/** Weight for a drop set: a fraction of the set above it, rounded to something loadable. */
export function dropWeight(
  previousKg: number,
  round: (kg: number) => number,
  pct: number = dropSet.pctOfPrevious,
): number {
  return round((previousKg * pct) / 100);
}

export interface GroupMember {
  id: string;
  order: number;
  supersetGroup: number | null;
}

/** The rest timer starts after a plain exercise, or after the last exercise of a superset round. */
export function startsRest(members: GroupMember[], exerciseId: string): boolean {
  const me = members.find((m) => m.id === exerciseId);
  if (!me || me.supersetGroup === null) return true;
  const group = members.filter((m) => m.supersetGroup === me.supersetGroup);
  return Math.max(...group.map((m) => m.order)) === me.order;
}

export interface CardSets {
  id: string;
  order: number;
  supersetGroup: number | null;
  sets: { id: string; done: boolean }[];
}

/**
 * Which set should be active after one is completed. In a superset the focus moves to the
 * next exercise of the group; otherwise to the next open set of the same exercise, then on
 * to the following exercises.
 */
export function nextActiveSet(cards: CardSets[], completedSetId: string): string | null {
  const sorted = [...cards].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((c) => c.sets.some((s) => s.id === completedSetId));
  if (idx === -1) return null;
  const card = sorted[idx];
  const open = (c: CardSets) => c.sets.find((s) => !s.done)?.id ?? null;

  if (card.supersetGroup !== null) {
    const group = sorted.filter((c) => c.supersetGroup === card.supersetGroup);
    const at = group.findIndex((c) => c.id === card.id);
    for (let k = 1; k <= group.length; k++) {
      const found = open(group[(at + k) % group.length]);
      if (found) return found;
    }
  } else {
    const same = open(card);
    if (same) return same;
  }
  for (let k = idx + 1; k < sorted.length; k++) {
    const found = open(sorted[k]);
    if (found) return found;
  }
  for (let k = 0; k < idx; k++) {
    const found = open(sorted[k]);
    if (found) return found;
  }
  return null;
}

export interface ExerciseInfo {
  id: string;
  name: string;
  movementPattern: string;
  primaryMuscles: string[];
  equipment: string;
  archived?: boolean;
}

/**
 * Swap candidates: same movement pattern and at least one shared primary muscle,
 * equipment you have used before first, then by name.
 */
export function rankAlternatives(
  current: ExerciseInfo,
  all: ExerciseInfo[],
  equipmentUse: Record<string, number>,
): ExerciseInfo[] {
  return all
    .filter(
      (e) =>
        e.id !== current.id &&
        !e.archived &&
        e.movementPattern === current.movementPattern &&
        e.primaryMuscles.some((m) => current.primaryMuscles.includes(m)),
    )
    .sort(
      (a, b) =>
        (equipmentUse[b.equipment] ?? 0) - (equipmentUse[a.equipment] ?? 0) ||
        a.name.localeCompare(b.name),
    );
}

export interface SummarySet {
  setType: SetType;
  weightKg: number;
  reps: number;
  isPr: boolean;
  primary: string[];
  secondary: string[];
}

export interface WorkoutSummary {
  durationMin: number;
  sets: number;
  volumeKg: number;
  prs: number;
  muscles: Record<string, number>;
}

/** Totals for the finish screen. Only completed sets are passed in. Warm-ups count for none of it. */
export function summarizeWorkout(
  sets: SummarySet[],
  startedAt: string,
  endedAt: string,
): WorkoutSummary {
  const working = sets.filter((s) => countsAsWorking(s.setType));
  return {
    durationMin: Math.max(
      0,
      Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000),
    ),
    sets: working.length,
    volumeKg: working.reduce((v, s) => v + s.weightKg * s.reps, 0),
    prs: sets.filter((s) => s.isPr).length,
    muscles: countMuscleSets(sets),
  };
}

/** Next position in a program, or done when the last day of the last week was completed. */
export function advancePosition(
  pos: { week: number; day: number },
  daysPerWeek: number,
  weeks: number,
): { week: number; day: number; done: boolean } {
  const day = pos.day + 1;
  if (day < daysPerWeek) return { week: pos.week, day, done: false };
  const week = pos.week + 1;
  if (week < weeks) return { week, day: 0, done: false };
  return { week: pos.week, day: pos.day, done: true };
}
