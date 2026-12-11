import type { LoadType, Program, ProgressionRule, SetType } from './types';

/** Portable program shape used by seed files and JSON export/import. */
export const PROGRAM_SCHEMA_VERSION = 1;

export interface TreeSet {
  setType: SetType;
  repsMin: number;
  repsMax: number;
  loadType: LoadType;
  loadValue: number | null;
  rpeTarget: number | null;
  restSec: number | null;
}

export interface TreeExercise {
  /** seedKey of a seed exercise, or the exercise name for a custom one. */
  exercise: string;
  supersetGroup: number | null;
  notes: string;
  progressionRule: ProgressionRule;
  /** Suggested swaps, as seedKeys or custom exercise names. */
  alternatives?: string[];
  sets: TreeSet[];
}

export interface TreeDay {
  weekIndex: number;
  dayIndex: number;
  name: string;
  notes?: string;
  exercises: TreeExercise[];
}

/** Definition of a user-made exercise carried inside an exported program. */
export interface ExerciseDef {
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string;
  movementPattern: string;
}

export interface ProgramTree {
  schemaVersion: number;
  seedKey?: string;
  title: string;
  description: string;
  goal: Program['goal'];
  level: Program['level'];
  equipmentTags: string[];
  minutesPerWorkout: number;
  phases?: { name: string; startWeek: number; endWeek: number }[];
  customExercises?: ExerciseDef[];
  days: TreeDay[];
}
