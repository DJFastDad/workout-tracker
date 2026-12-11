import { generator as cfg } from '../config';
import type { ProgressionRule, SetType } from '../data/types';
import type { ProgramTree, TreeDay, TreeExercise, TreeSet } from '../data/programTree';

export type EquipmentProfile = 'full_gym' | 'garage_gym' | 'dumbbell_only' | 'home';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Goal = 'strength' | 'muscle' | 'general';

export interface GenExercise {
  id: string;
  name: string;
  primary: string[];
  secondary: string[];
  equipment: string;
  pattern: string;
  strengthLift: string | null;
}

export interface GeneratorInput {
  goal: Goal;
  daysPerWeek: number;
  sessionMinutes: number;
  equipment: EquipmentProfile;
  experience: Experience;
  excludedIds: string[];
  weeks?: number;
}

export interface GeneratorResult {
  tree: ProgramTree;
  /** Plain-language notes, including any constraint that had to be relaxed. */
  notes: string[];
}

export class GeneratorError extends Error {}

const ALLOWED_EQUIPMENT: Record<EquipmentProfile, string[]> = {
  full_gym: [
    'barbell',
    'dumbbell',
    'machine',
    'cable',
    'bodyweight',
    'kettlebell',
    'band',
    'smith',
    'ez_bar',
  ],
  garage_gym: ['barbell', 'dumbbell', 'bodyweight', 'kettlebell', 'band', 'ez_bar'],
  dumbbell_only: ['dumbbell', 'bodyweight'],
  home: ['dumbbell', 'bodyweight', 'band', 'kettlebell'],
};

const MAIN_ORDER = [
  'barbell',
  'smith',
  'dumbbell',
  'machine',
  'cable',
  'kettlebell',
  'ez_bar',
  'bodyweight',
  'band',
];
const OTHER_ORDER = [
  'dumbbell',
  'cable',
  'machine',
  'barbell',
  'ez_bar',
  'kettlebell',
  'smith',
  'bodyweight',
  'band',
];

const COMPOUND = new Set([
  'squat',
  'hinge',
  'horizontal_press',
  'vertical_press',
  'horizontal_pull',
  'vertical_pull',
  'lunge',
]);

type Role = 'main' | 'compound' | 'isolation';
interface Slot {
  pattern: string;
  role: Role;
  muscle?: string;
}

const s = (pattern: string, role: Role, muscle?: string): Slot => ({ pattern, role, muscle });

const DAY_TEMPLATES: Record<string, { name: string; slots: Slot[] }> = {
  fullA: {
    name: 'Full Body A',
    slots: [
      s('squat', 'main'),
      s('horizontal_press', 'main'),
      s('horizontal_pull', 'compound'),
      s('hinge', 'compound'),
      s('vertical_press', 'compound'),
      s('isolation_upper', 'isolation', 'biceps'),
      s('core', 'isolation'),
    ],
  },
  fullB: {
    name: 'Full Body B',
    slots: [
      s('hinge', 'main'),
      s('vertical_press', 'main'),
      s('vertical_pull', 'compound'),
      s('lunge', 'compound'),
      s('horizontal_press', 'compound'),
      s('isolation_upper', 'isolation', 'triceps'),
      s('isolation_lower', 'isolation', 'calves'),
    ],
  },
  fullC: {
    name: 'Full Body C',
    slots: [
      s('squat', 'main'),
      s('horizontal_pull', 'main'),
      s('horizontal_press', 'compound'),
      s('vertical_pull', 'compound'),
      s('hinge', 'compound'),
      s('isolation_upper', 'isolation', 'side_delts'),
      s('core', 'isolation'),
    ],
  },
  upperA: {
    name: 'Upper A',
    slots: [
      s('horizontal_press', 'main'),
      s('horizontal_pull', 'compound'),
      s('vertical_press', 'compound'),
      s('vertical_pull', 'compound'),
      s('isolation_upper', 'isolation', 'biceps'),
      s('isolation_upper', 'isolation', 'triceps'),
      s('isolation_upper', 'isolation', 'side_delts'),
    ],
  },
  upperB: {
    name: 'Upper B',
    slots: [
      s('vertical_press', 'main'),
      s('vertical_pull', 'compound'),
      s('horizontal_press', 'compound'),
      s('horizontal_pull', 'compound'),
      s('isolation_upper', 'isolation', 'rear_delts'),
      s('isolation_upper', 'isolation', 'triceps'),
      s('isolation_upper', 'isolation', 'biceps'),
    ],
  },
  lowerA: {
    name: 'Lower A',
    slots: [
      s('squat', 'main'),
      s('hinge', 'compound'),
      s('lunge', 'compound'),
      s('isolation_lower', 'isolation', 'hamstrings'),
      s('isolation_lower', 'isolation', 'calves'),
      s('core', 'isolation'),
    ],
  },
  lowerB: {
    name: 'Lower B',
    slots: [
      s('hinge', 'main'),
      s('squat', 'compound'),
      s('lunge', 'compound'),
      s('isolation_lower', 'isolation', 'quads'),
      s('isolation_lower', 'isolation', 'calves'),
      s('core', 'isolation'),
    ],
  },
  push: {
    name: 'Push',
    slots: [
      s('horizontal_press', 'main'),
      s('vertical_press', 'compound'),
      s('horizontal_press', 'compound'),
      s('isolation_upper', 'isolation', 'side_delts'),
      s('isolation_upper', 'isolation', 'triceps'),
      s('isolation_upper', 'isolation', 'chest'),
    ],
  },
  pull: {
    name: 'Pull',
    slots: [
      s('vertical_pull', 'main'),
      s('horizontal_pull', 'compound'),
      s('horizontal_pull', 'compound'),
      s('isolation_upper', 'isolation', 'rear_delts'),
      s('isolation_upper', 'isolation', 'biceps'),
      s('isolation_upper', 'isolation', 'forearms'),
    ],
  },
  legs: {
    name: 'Legs',
    slots: [
      s('squat', 'main'),
      s('hinge', 'compound'),
      s('lunge', 'compound'),
      s('isolation_lower', 'isolation', 'hamstrings'),
      s('isolation_lower', 'isolation', 'calves'),
      s('core', 'isolation'),
    ],
  },
};

const SPLITS: Record<number, string[]> = {
  2: ['fullA', 'fullB'],
  3: ['fullA', 'fullB', 'fullC'],
  4: ['upperA', 'lowerA', 'upperB', 'lowerB'],
  5: ['push', 'pull', 'legs', 'upperA', 'lowerA'],
  6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
};

const REPS = cfg.reps;
const REST = cfg.restSec;

const minutesFor = (sets: number, rest: number): number => sets * (0.8 + rest / 60);

interface Pick {
  exercise: GenExercise;
  slot: Slot;
  sets: number;
}

function rank(order: string[], equipment: string): number {
  const i = order.indexOf(equipment);
  return i === -1 ? order.length : i;
}

function chooseExercise(
  slot: Slot,
  pool: GenExercise[],
  usedToday: Set<string>,
  usage: Map<string, number>,
): GenExercise | null {
  let candidates = pool.filter((e) => e.pattern === slot.pattern && !usedToday.has(e.id));
  if (slot.muscle) {
    const specific = candidates.filter((e) => e.primary.includes(slot.muscle as string));
    if (specific.length) candidates = specific;
  }
  if (candidates.length === 0) return null;
  const order = slot.role === 'main' ? MAIN_ORDER : OTHER_ORDER;
  const score = (e: GenExercise): number =>
    (usage.get(e.id) ?? 0) * 10 +
    rank(order, e.equipment) +
    (slot.role === 'main' && e.strengthLift ? -5 : 0);
  return [...candidates].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
}

function dayMinutes(picks: Pick[], goal: Goal): number {
  return picks.reduce((sum, p) => sum + minutesFor(p.sets, REST[goal][p.slot.role]), 0);
}

export function generateProgram(input: GeneratorInput, exercises: GenExercise[]): GeneratorResult {
  const notes: string[] = [];
  const goal = input.goal;
  const weeks = input.weeks ?? cfg.defaultWeeks;
  const days = Math.min(6, Math.max(2, Math.round(input.daysPerWeek)));
  if (days !== input.daysPerWeek)
    notes.push(`Days per week changed to ${days} (allowed range is 2 to 6).`);
  const allowed = new Set(ALLOWED_EQUIPMENT[input.equipment]);
  const excluded = new Set(input.excludedIds);
  const pool = exercises.filter((e) => allowed.has(e.equipment) && !excluded.has(e.id));
  if (pool.length === 0)
    throw new GeneratorError('No exercises match your equipment and exclusions.');

  const perDay = Math.min(
    cfg.maxExercisesPerDay,
    Math.max(cfg.minExercisesPerDay, Math.round(input.sessionMinutes / (3 * cfg.minutesPerSet))),
  );
  const baseSets = (role: Role): number =>
    role === 'main' && input.experience !== 'beginner' ? 4 : 3;

  // Choose exercises for each training day of one week.
  const usage = new Map<string, number>();
  const plan: Pick[][] = [];
  for (const key of SPLITS[days]) {
    const template = DAY_TEMPLATES[key];
    const usedToday = new Set<string>();
    const picks: Pick[] = [];
    for (const slot of template.slots) {
      if (picks.length >= perDay) break;
      const ex = chooseExercise(slot, pool, usedToday, usage);
      if (!ex) continue;
      usedToday.add(ex.id);
      usage.set(ex.id, (usage.get(ex.id) ?? 0) + 1);
      picks.push({ exercise: ex, slot, sets: baseSets(slot.role) });
    }
    // Fallback so a day is never nearly empty when the equipment pool is small.
    for (const e of pool) {
      if (picks.length >= Math.min(cfg.minExercisesPerDay, pool.length)) break;
      if (usedToday.has(e.id)) continue;
      usedToday.add(e.id);
      picks.push({
        exercise: e,
        slot: { pattern: e.pattern, role: COMPOUND.has(e.pattern) ? 'compound' : 'isolation' },
        sets: 3,
      });
      notes.push(`${template.name} was short of matching exercises, so ${e.name} was added.`);
    }
    plan.push(picks);
  }

  // Hard limit: session length. Drop the lowest-priority (last) exercise, then trim sets.
  const limit = input.sessionMinutes * 1.1;
  plan.forEach((picks, d) => {
    while (dayMinutes(picks, goal) > limit && picks.length > 2) {
      const dropped = picks.pop() as Pick;
      notes.push(
        `${DAY_TEMPLATES[SPLITS[days][d]].name}: dropped ${dropped.exercise.name} to fit ${input.sessionMinutes} minutes.`,
      );
    }
    while (dayMinutes(picks, goal) > limit) {
      const biggest = [...picks].sort((a, b) => b.sets - a.sets)[0];
      if (biggest.sets <= cfg.minSetsPerExercise) break;
      biggest.sets--;
    }
  });

  // Soft target: weekly hard sets per muscle, by experience. Small muscles aim lower.
  const target = cfg.weeklySetTargets[input.experience];
  const goalFor = (mu: string): { min: number; max: number } => {
    const f = cfg.smallMuscles.includes(mu) ? cfg.smallMuscleFraction : 1;
    return { min: Math.round(target.min * f), max: Math.round(target.max * f) };
  };
  const weekly = (): Map<string, number> => {
    const m = new Map<string, number>();
    for (const p of plan.flat()) {
      for (const mu of p.exercise.primary) m.set(mu, (m.get(mu) ?? 0) + p.sets);
      for (const mu of p.exercise.secondary) m.set(mu, (m.get(mu) ?? 0) + p.sets * 0.5);
    }
    return m;
  };
  const trained = new Set(plan.flat().flatMap((p) => p.exercise.primary));
  for (let guard = 0; guard < 400; guard++) {
    const totals = weekly();
    let changed = false;
    for (const mu of trained) {
      const total = totals.get(mu) ?? 0;
      const goalSets = goalFor(mu);
      if (total < goalSets.min) {
        const options = plan
          .flatMap((picks) =>
            picks.filter((p) => p.exercise.primary.includes(mu)).map((p) => ({ p, picks })),
          )
          .filter(
            ({ p, picks }) =>
              p.sets < cfg.maxSetsPerExercise &&
              dayMinutes(picks, goal) + minutesFor(1, REST[goal][p.slot.role]) <= limit,
          )
          .sort((a, b) => a.p.sets - b.p.sets);
        if (options.length) {
          options[0].p.sets++;
          changed = true;
        }
      } else if (total > goalSets.max) {
        // Only trim an exercise when none of its primary muscles would fall under target.
        const safe = plan
          .flat()
          .filter(
            (p) =>
              p.exercise.primary.includes(mu) &&
              p.sets > cfg.minSetsPerExercise &&
              p.exercise.primary.every((m2) => (totals.get(m2) ?? 0) - 1 >= goalFor(m2).min),
          )
          .sort((a, b) => b.sets - a.sets);
        if (safe.length) {
          safe[0].sets--;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  const finalTotals = weekly();
  for (const mu of [...trained].sort()) {
    const total = finalTotals.get(mu) ?? 0;
    const goalSets = goalFor(mu);
    if (total < goalSets.min) {
      notes.push(
        `${mu.replace('_', ' ')} gets ${Math.round(total)} weekly sets, below the ${goalSets.min} target, because of the ${input.sessionMinutes}-minute session limit and the number of exercise slots.`,
      );
    }
  }

  const tree = buildTree(input, plan, weeks, goal, days);
  return { tree, notes };
}

function buildTree(
  input: GeneratorInput,
  plan: Pick[][],
  weeks: number,
  goal: Goal,
  days: number,
): ProgramTree {
  const treeDays: TreeDay[] = [];
  const deloadWeek = weeks - 1;
  const phases =
    weeks >= 4
      ? [
          { name: 'Base', startWeek: 0, endWeek: Math.floor((weeks - 1) / 2) - 1 },
          { name: 'Build', startWeek: Math.floor((weeks - 1) / 2), endWeek: weeks - 2 },
          { name: 'Deload', startWeek: deloadWeek, endWeek: deloadWeek },
        ]
      : undefined;

  for (let w = 0; w < weeks; w++) {
    const deload = weeks >= 4 && w === deloadWeek;
    const progress = weeks > 2 ? Math.min(w, weeks - 2) / (weeks - 2) : 0;
    plan.forEach((picks, d) => {
      const exercises: TreeExercise[] = picks.map((p) =>
        buildExercise(input, p, progress, deload, goal),
      );
      treeDays.push({
        weekIndex: w,
        dayIndex: d,
        name: DAY_TEMPLATES[SPLITS[days][d]].name,
        exercises,
      });
    });
  }

  const minutes = Math.round(Math.max(...plan.map((p) => dayMinutes(p, goal))));
  const goalName = { strength: 'Strength', muscle: 'Muscle', general: 'General' }[goal];
  const tags = {
    full_gym: 'full_gym',
    garage_gym: 'garage_gym',
    dumbbell_only: 'dumbbell_only',
    home: 'at_home',
  }[input.equipment];
  return {
    schemaVersion: 1,
    title: `${days}-Day ${goalName} (${input.experience})`,
    description: `A ${weeks}-week ${goalName.toLowerCase()} plan for ${days} days a week, built from your equipment and exclusions. The final week is a lighter deload.`,
    goal,
    level: input.experience,
    equipmentTags: [tags],
    minutesPerWorkout: minutes,
    phases,
    days: treeDays,
  };
}

function buildExercise(
  input: GeneratorInput,
  p: Pick,
  progress: number,
  deload: boolean,
  goal: Goal,
): TreeExercise {
  const role = p.slot.role;
  const [lo, hi] = REPS[goal][role];
  const usePct = input.experience !== 'beginner' && role === 'main';
  const beginnerMain = input.experience === 'beginner' && role === 'main';
  const setCount = deload ? Math.max(1, Math.ceil(p.sets * cfg.deloadSetFraction)) : p.sets;
  const rest = REST[goal][role];

  let repsMin = lo;
  let repsMax = hi;
  if (beginnerMain) repsMin = repsMax = cfg.beginnerMainReps[goal];
  if (usePct && goal === 'strength') repsMin = repsMax = Math.round(hi - progress * (hi - lo));

  const rule: ProgressionRule = usePct
    ? { type: 'none' }
    : beginnerMain
      ? { type: 'linear' }
      : { type: 'double', repMin: repsMin, repMax: repsMax };

  const sets: TreeSet[] = [];
  for (let i = 0; i < setCount; i++) {
    let loadType: TreeSet['loadType'] = 'rpe';
    let loadValue: number | null = null;
    let rpeTarget: number | null;
    if (deload) rpeTarget = cfg.deloadRpe;
    else if (input.experience === 'beginner')
      rpeTarget = cfg.beginnerRpe.min + progress * (cfg.beginnerRpe.max - cfg.beginnerRpe.min);
    else
      rpeTarget =
        role === 'main' ? 7.5 + progress : 8 + progress * (role === 'isolation' ? 1.5 : 1);
    rpeTarget = Math.min(10, Math.round(rpeTarget * 2) / 2);
    if (usePct) {
      loadType = 'pct1rm';
      const { base, step } = cfg.pct[goal];
      loadValue = deload
        ? base - 5
        : Math.min(100, Math.round((base + step * progress) / 2.5) * 2.5);
    }
    const setType: SetType = 'working';
    sets.push({ setType, repsMin, repsMax, loadType, loadValue, rpeTarget, restSec: rest });
  }
  return { exercise: p.exercise.id, supersetGroup: null, notes: '', progressionRule: rule, sets };
}
