export type Unit = 'kg' | 'lb';
export type Theme = 'light' | 'dark' | 'system';
export type Sex = 'male' | 'female' | 'unspecified';
export type SetType = 'warmup' | 'working' | 'drop' | 'failure';
export type LoadType = 'absolute' | 'pct1rm' | 'rpe' | 'bodyweight';
export type StrengthLift = 'squat' | 'deadlift' | 'bench' | 'ohp' | 'pull';
export type ProgressionType = 'none' | 'linear' | 'double' | 'missed' | 'rpe';

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Settings extends BaseRecord {
  unit: Unit;
  defaultBarKg: number;
  plateInventory: { kg: number; count: number | null }[];
  defaultRestSec: number;
  theme: Theme;
  sex: Sex;
  birthYear: number | null;
  bodyweightKg: number | null;
  reminders: { weeklyPreview: boolean; dailyTime: string | null };
  lastBackupAt: string | null;
  weekStartDay: number;
  largeText: boolean;
  restSound: boolean;
  restVibrate: boolean;
  /** Auto progression and next-cycle step sizes in kg. Unset means use the defaults in config. */
  incrementUpperKg?: number | null;
  incrementLowerKg?: number | null;
  firstRunDone: boolean;
  seedVersion: number;
}

export interface Exercise extends BaseRecord {
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  movementPattern: string;
  strengthLift: StrengthLift | null;
  instructions: string;
  isCustom: boolean;
  archived: boolean;
  seedKey?: string;
}

export interface ProgressionRule {
  type: ProgressionType;
  incrementKg?: number;
  repMin?: number;
  repMax?: number;
  failThreshold?: number;
  deloadPct?: number;
}

export interface Program extends BaseRecord {
  title: string;
  description: string;
  goal: 'strength' | 'muscle' | 'general';
  level: 'beginner' | 'intermediate' | 'advanced';
  equipmentTags: string[];
  daysPerWeek: number;
  weeks: number;
  minutesPerWorkout: number;
  origin: 'seed' | 'generated' | 'user' | 'imported';
  favorite: boolean;
  userRating: number | null;
  notes: string;
  seedKey?: string;
  /** Position in the bundled seed list, for the Recommended sort. */
  seedOrder?: number;
  /** Set on the private copy a started program runs from, so edits never touch the shared original. */
  runCopyOf?: string;
  phases?: { name: string; startWeek: number; endWeek: number }[];
}

export interface ProgramDay extends BaseRecord {
  programId: string;
  weekIndex: number;
  dayIndex: number;
  name: string;
  notes?: string;
}

export interface ProgramExercise extends BaseRecord {
  programDayId: string;
  order: number;
  exerciseId: string;
  supersetGroup: number | null;
  notes: string;
  progressionRule: ProgressionRule;
  /** Exercise ids the program suggests as swaps for this exercise. */
  alternatives?: string[];
}

export interface ProgramSet extends BaseRecord {
  programExerciseId: string;
  setIndex: number;
  setType: SetType;
  repsMin: number;
  repsMax: number;
  loadType: LoadType;
  loadValue: number | null;
  rpeTarget: number | null;
  restSec: number | null;
}

export interface UserProgram extends BaseRecord {
  programId: string;
  startedAt: string;
  currentWeek: number;
  currentDay: number;
  status: 'active' | 'paused' | 'done';
  trainingMaxes: Record<string, number>;
  autoProgression: boolean;
}

export interface Workout extends BaseRecord {
  userProgramId: string | null;
  programDayId: string | null;
  /** Program position this workout was started from, for display and for advancing. */
  weekIndex?: number;
  dayIndex?: number;
  name: string;
  startedAt: string;
  endedAt: string | null;
  notes: string;
}

export interface WorkoutExercise extends BaseRecord {
  workoutId: string;
  exerciseId: string;
  order: number;
  supersetGroup: number | null;
  swappedFromExerciseId: string | null;
  notes: string;
  /** The program exercise this came from, used for "all future weeks" edits. */
  programExerciseId?: string | null;
  progressionRule?: ProgressionRule;
  /** Why auto progression chose today's weight, shown under the exercise name. */
  progressionNote?: string | null;
}

export interface LoggedSet extends BaseRecord {
  workoutExerciseId: string;
  exerciseId: string;
  workoutId: string;
  setIndex: number;
  setType: SetType;
  weightKg: number;
  reps: number;
  rpe: number | null;
  rir: number | null;
  /** null while the set is planned but not done. */
  completedAt: string | null;
  isPr: boolean;
  e1rmKg: number | null;
  restSec?: number | null;
  targetRepsMin?: number;
  targetRepsMax?: number;
  targetRpe?: number | null;
  /** Bodyweight when the set was logged, used for bodyweight exercises such as pull-ups. */
  bodyweightKg?: number | null;
}

export type RecordType = 'bestSet' | 'e1rm' | 'maxSetVolume' | 'repsAtN';

export interface PersonalRecord extends BaseRecord {
  exerciseId: string;
  recordType: RecordType;
  /** 0 when the record type has no rep count; IndexedDB cannot index null. */
  repCount: number;
  valueKg: number;
  loggedSetId: string;
  achievedAt: string;
}

export interface BodyMetric extends BaseRecord {
  date: string;
  bodyweightKg: number;
}

export interface ProgressPhoto extends BaseRecord {
  takenAt: string;
  blob: Blob;
  note: string;
}

export interface WeeklyReport extends BaseRecord {
  weekStart: string;
  workouts: number;
  minutes: number;
  volumeKg: number;
  prs: number;
  muscles: Record<string, number>;
  streakWeeks: number;
}
