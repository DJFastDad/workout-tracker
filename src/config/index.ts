// Every tunable number lives here. Weights are kilograms unless a name says otherwise.

export const KG_PER_LB = 0.45359237;

export const defaults = {
  unit: 'kg' as 'kg' | 'lb',
  defaultBarKg: { kg: 20, lb: 45 * KG_PER_LB },
  plateInventoryKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  plateInventoryLb: [45, 35, 25, 10, 5, 2.5],
  defaultRestSec: 120,
  restAdjustSec: 15,
  weekStartDay: 1, // Monday
  backupReminderDays: 14,
  theme: 'system' as 'light' | 'dark' | 'system',
};

export const seedVersion = 3;
/** Seed programs replaced by a corrected version: hidden on the next seed load, history kept. */
export const retiredSeedPrograms = ['program-bodybuilding-transformation-beginner'];
export const dbName = 'lifting-tracker';
export const schemaVersion = 1;

/** Display rounding: kg to the nearest 0.25, lb to the nearest 0.5. */
export const displayRounding = { kg: 0.25, lb: 0.5 };

/** Used to round weights on non-barbell exercises (dumbbells, machines). */
export const loadIncrement = { kg: 2.5, lb: 5 };

export const e1rm = {
  formula: 'epley' as 'epley' | 'brzycki',
  /** Sets above this rep count are ignored for e1RM. */
  maxReps: 12,
};

export const records = {
  /** Best weight is tracked at 1..repCountMax reps. */
  repCountMax: 12,
};

export const progression = {
  /** Default increments by body region, in kg (lb users get 5 / 10 lb through conversion at display). */
  upperIncrementKg: 2.5,
  lowerIncrementKg: 5,
  /** Missed-rep adjustment: misses in a row before repeat / drop. */
  repeatAfterMisses: 2,
  dropAfterMisses: 3,
  deloadPct: 10,
  /** RPE rule: how far from target before the weight moves. */
  rpeTolerance: 1,
};

export const warmup = {
  restSec: 60,
  steps: [
    { pct: 40, reps: 5 },
    { pct: 60, reps: 3 },
    { pct: 80, reps: 2 },
  ],
};

/** Rest timer: button step, upper limit, and the beep. */
export const restTimer = { adjustSec: 15, maxSec: 900, beepHz: 880, beepMs: 220, beeps: 3 };

export const dropSet = { pctOfPrevious: 80 };

export const muscleTracker = {
  primaryWeight: 1,
  secondaryWeight: 0.5,
  bandMin: 10,
  bandMax: 20,
};

export const programFinish = { upperBumpKg: 2.5, lowerBumpKg: 5, trainingMaxFromE1rm: 0.9 };

/** Strength Score. Standards are in src/seed/standards.json. */
export const scoring = {
  levelNames: ['Novice', 'Intermediate', 'Advanced', 'Elite', 'Super Elite'],
  belowNovice: 'Beginner',
  /** Score at each threshold: 0 at ratio 0, then these for the five levels. */
  anchors: [20, 40, 60, 80, 100],
  sexFactor: {
    female: { squat: 0.8, deadlift: 0.8, bench: 0.6, ohp: 0.6, pull: 0.7 },
    male: { squat: 1, deadlift: 1, bench: 1, ohp: 1, pull: 1 },
    unspecified: { squat: 1, deadlift: 1, bench: 1, ohp: 1, pull: 1 },
  },
  ageFreeUntil: 39,
  ageDropPerYear: 0.01,
  ageFloor: 0.7,
};

export const generator = {
  /** Choices offered by the Generate screen. */
  ui: { sessionMinutes: [30, 45, 60, 75, 90], weeks: [4, 6, 8, 10, 12] },
  defaultWeeks: 8,
  weeklySetTargets: {
    beginner: { min: 10, max: 12 },
    intermediate: { min: 12, max: 16 },
    advanced: { min: 14, max: 20 },
  },
  deloadSetFraction: 0.6,
  deloadRpe: 6,
  beginnerRpe: { min: 7, max: 8 },
  /** Rough minutes per working set (lifting plus rest) used to fit a session length. */
  minutesPerSet: 2.6,
  minExercisesPerDay: 3,
  maxExercisesPerDay: 8,
  maxSetsPerExercise: 6,
  minSetsPerExercise: 2,
  /** Small muscles aim for this fraction of the weekly set target. */
  smallMuscles: [
    'rear_delts',
    'side_delts',
    'forearms',
    'calves',
    'abs',
    'obliques',
    'adductors',
    'traps',
  ],
  smallMuscleFraction: 0.5,
  mainSets: 4,
  otherSets: 3,
  /** Rep ranges by goal and role, as [min, max]. */
  reps: {
    strength: { main: [3, 5], compound: [5, 8], isolation: [8, 12] },
    muscle: { main: [6, 10], compound: [8, 12], isolation: [10, 15] },
    general: { main: [6, 8], compound: [8, 12], isolation: [10, 15] },
  } as Record<
    'strength' | 'muscle' | 'general',
    Record<'main' | 'compound' | 'isolation', [number, number]>
  >,
  restSec: {
    strength: { main: 180, compound: 120, isolation: 75 },
    muscle: { main: 120, compound: 90, isolation: 60 },
    general: { main: 120, compound: 90, isolation: 60 },
  },
  beginnerMainReps: { strength: 5, muscle: 8, general: 8 },
  /** Percent of training max for the main lift: starts at base and rises by step over the block. */
  pct: {
    strength: { base: 82, step: 16 },
    muscle: { base: 74, step: 10 },
    general: { base: 74, step: 10 },
    deloadDrop: 5,
  },
  rpeMain: { start: 7.5, gain: 1 },
  rpeOther: { start: 8, gain: 1, gainIsolation: 1.5 },
};

/** Progress screen tunables. */
export const progressView = {
  recentPrs: 10,
  movingAverageDays: 7,
  repTableMax: 12,
  photoMaxEdgePx: 1600,
  photoQuality: 0.85,
  compareMin: 2,
  compareMax: 4,
  trendWeeks: 12,
};

/** Program builder defaults for new programs, exercises and sets. */
export const builder = {
  defaultSets: 3,
  defaultRepsMin: 8,
  defaultRepsMax: 12,
  defaultRestSec: 90,
  defaultMinutes: 60,
};

/** Share images and the Year in Review. */
export const share = {
  widthPx: 1080,
  heightPx: 1350,
  topLifts: 5,
  biggestPrs: 5,
  accent: '#2f6df6',
  background: '#0f1115',
  text: '#f4f5f7',
  muted: '#9aa1ad',
} as const;
