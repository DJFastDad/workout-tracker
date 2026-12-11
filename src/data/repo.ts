import { db } from './db';
import { defaults, seedVersion } from '../config';
import { nowIso, stamp } from './ids';
import type { Exercise, Program, ProgramDay, ProgramExercise, ProgramSet, Settings } from './types';
import type { ProgramTree } from './programTree';

export function defaultSettings(): Settings {
  const inventory = defaults.plateInventoryKg.map((kg) => ({ kg, count: null }));
  return {
    ...stamp({}),
    id: 'settings',
    unit: defaults.unit,
    defaultBarKg: defaults.defaultBarKg.kg,
    plateInventory: inventory,
    defaultRestSec: defaults.defaultRestSec,
    theme: defaults.theme,
    sex: 'unspecified',
    birthYear: null,
    bodyweightKg: null,
    reminders: { weeklyPreview: false, dailyTime: null },
    lastBackupAt: null,
    weekStartDay: defaults.weekStartDay,
    largeText: false,
    restSound: true,
    restVibrate: true,
    firstRunDone: false,
    seedVersion: 0,
  };
}

export const settingsRepo = {
  async get(): Promise<Settings> {
    const row = await db.settings.get('settings');
    if (row) return row;
    const created = defaultSettings();
    await db.settings.put(created);
    return created;
  },
  async update(patch: Partial<Settings>): Promise<Settings> {
    const current = await settingsRepo.get();
    const next = { ...current, ...patch, id: 'settings', updatedAt: nowIso() };
    await db.settings.put(next);
    return next;
  },
};

export const exerciseRepo = {
  listActive: () => db.exercises.filter((e) => !e.archived && !e.deletedAt).toArray(),
  get: (id: string) => db.exercises.get(id),
};

export const programRepo = {
  list: () => db.programs.filter((p) => !p.deletedAt).toArray(),
  get: (id: string) => db.programs.get(id),
};

/** Insert a portable program tree. Resolves exercises by seedKey, then by name; creates custom ones if absent. */
export async function insertProgramTree(
  tree: ProgramTree,
  origin: Program['origin'],
  extra: Partial<Program> = {},
): Promise<string> {
  const exercises = await db.exercises.toArray();
  const bySeed = new Map(
    exercises.filter((e) => e.seedKey).map((e) => [e.seedKey as string, e.id]),
  );
  const byName = new Map(exercises.map((e) => [e.name.toLowerCase(), e.id]));

  const program: Program = {
    ...stamp({}),
    title: tree.title,
    description: tree.description,
    goal: tree.goal,
    level: tree.level,
    equipmentTags: tree.equipmentTags,
    daysPerWeek: Math.max(0, ...tree.days.map((d) => d.dayIndex + 1)),
    weeks: Math.max(0, ...tree.days.map((d) => d.weekIndex + 1)),
    minutesPerWorkout: tree.minutesPerWorkout,
    origin,
    favorite: false,
    userRating: null,
    notes: '',
    seedKey: tree.seedKey,
    phases: tree.phases,
    ...extra,
  };

  const newExercises: Exercise[] = [];
  const days: ProgramDay[] = [];
  const progExercises: ProgramExercise[] = [];
  const sets: ProgramSet[] = [];
  for (const day of tree.days) {
    const d = {
      ...stamp({}),
      programId: program.id,
      weekIndex: day.weekIndex,
      dayIndex: day.dayIndex,
      name: day.name,
      notes: day.notes,
    };
    days.push(d);
    day.exercises.forEach((ex, order) => {
      let exerciseId = bySeed.get(ex.exercise) ?? byName.get(ex.exercise.toLowerCase());
      if (!exerciseId) {
        const def = tree.customExercises?.find(
          (c) => c.name.toLowerCase() === ex.exercise.toLowerCase(),
        );
        const custom: Exercise = {
          ...stamp({}),
          name: ex.exercise,
          primaryMuscles: def?.primaryMuscles ?? [],
          secondaryMuscles: def?.secondaryMuscles ?? [],
          equipment: def?.equipment ?? 'bodyweight',
          movementPattern: def?.movementPattern ?? 'isolation_upper',
          strengthLift: null,
          instructions: '',
          isCustom: true,
          archived: false,
        };
        newExercises.push(custom);
        byName.set(custom.name.toLowerCase(), custom.id);
        exerciseId = custom.id;
      }
      const pe = {
        ...stamp({}),
        programDayId: d.id,
        order,
        exerciseId,
        supersetGroup: ex.supersetGroup,
        notes: ex.notes,
        progressionRule: ex.progressionRule,
      };
      progExercises.push(pe);
      ex.sets.forEach((s, setIndex) =>
        sets.push({ ...stamp({}), programExerciseId: pe.id, setIndex, ...s }),
      );
    });
  }

  await db.transaction(
    'rw',
    [db.programs, db.programDays, db.programExercises, db.programSets, db.exercises],
    async () => {
      if (newExercises.length) await db.exercises.bulkAdd(newExercises);
      await db.programs.add(program);
      await db.programDays.bulkAdd(days);
      await db.programExercises.bulkAdd(progExercises);
      await db.programSets.bulkAdd(sets);
    },
  );
  return program.id;
}

export { seedVersion };
