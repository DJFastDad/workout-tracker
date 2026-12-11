import Dexie, { type EntityTable } from 'dexie';
import { dbName } from '../config';
import type {
  BodyMetric,
  Exercise,
  LoggedSet,
  PersonalRecord,
  Program,
  ProgramDay,
  ProgramExercise,
  ProgramSet,
  ProgressPhoto,
  Settings,
  UserProgram,
  WeeklyReport,
  Workout,
  WorkoutExercise,
} from './types';

export class LiftDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  programs!: EntityTable<Program, 'id'>;
  programDays!: EntityTable<ProgramDay, 'id'>;
  programExercises!: EntityTable<ProgramExercise, 'id'>;
  programSets!: EntityTable<ProgramSet, 'id'>;
  userPrograms!: EntityTable<UserProgram, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  workoutExercises!: EntityTable<WorkoutExercise, 'id'>;
  loggedSets!: EntityTable<LoggedSet, 'id'>;
  personalRecords!: EntityTable<PersonalRecord, 'id'>;
  bodyMetrics!: EntityTable<BodyMetric, 'id'>;
  progressPhotos!: EntityTable<ProgressPhoto, 'id'>;
  weeklyReports!: EntityTable<WeeklyReport, 'id'>;

  constructor(name = dbName) {
    super(name);
    // Version 1. Add later versions below with .upgrade() callbacks; never edit this one.
    this.version(1).stores({
      settings: 'id',
      exercises: 'id, name, isCustom, seedKey',
      programs: 'id, title, origin, favorite, seedKey',
      programDays: 'id, programId, [programId+weekIndex+dayIndex]',
      programExercises: 'id, programDayId',
      programSets: 'id, programExerciseId',
      userPrograms: 'id, programId, status',
      workouts: 'id, startedAt, userProgramId',
      workoutExercises: 'id, workoutId, exerciseId',
      loggedSets:
        'id, workoutId, workoutExerciseId, exerciseId, completedAt, [exerciseId+completedAt]',
      personalRecords: 'id, [exerciseId+recordType+repCount]',
      bodyMetrics: 'id, date',
      progressPhotos: 'id, takenAt',
      weeklyReports: 'id, weekStart',
    });
  }
}

export let db = new LiftDB();

/** Tests swap in a fresh database. */
export function useTestDb(name: string): LiftDB {
  db = new LiftDB(name);
  return db;
}
