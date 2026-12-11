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

export interface NewExercise {
  name: string;
  primaryMuscle: string;
  equipment: string;
  movementPattern?: string;
}

export const exerciseRepo = {
  /** Creates a custom exercise. Throws on a blank or duplicate name. */
  async createCustom(input: NewExercise): Promise<Exercise> {
    const name = input.name.trim();
    if (!name) throw new Error('Name the exercise first');
    const dupe = await db.exercises
      .filter((e) => !e.deletedAt && e.name.toLowerCase() === name.toLowerCase())
      .first();
    if (dupe) throw new Error('An exercise with that name already exists');
    const row: Exercise = {
      ...stamp({}),
      name,
      primaryMuscles: [input.primaryMuscle],
      secondaryMuscles: [],
      equipment: input.equipment,
      movementPattern: input.movementPattern ?? 'isolation_upper',
      strengthLift: null,
      instructions: '',
      isCustom: true,
      archived: false,
    };
    await db.exercises.add(row);
    return row;
  },
  listActive: () => db.exercises.filter((e) => !e.archived && !e.deletedAt).toArray(),
  get: (id: string) => db.exercises.get(id),
};

export const programRepo = {
  list: () => db.programs.filter((p) => !p.deletedAt).toArray(),
  get: (id: string) => db.programs.get(id),
};

interface Rows {
  program: Program;
  newExercises: Exercise[];
  days: ProgramDay[];
  progExercises: ProgramExercise[];
  sets: ProgramSet[];
}

/** Turns a portable tree into database rows. Resolves exercises by seedKey, then by name; creates custom ones if absent. */
async function buildRows(
  tree: ProgramTree,
  origin: Program['origin'],
  extra: Partial<Program> = {},
): Promise<Rows> {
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
  const resolveExercise = (name: string): string => {
    const found = bySeed.get(name) ?? byName.get(name.toLowerCase());
    if (found) return found;
    const def = tree.customExercises?.find((c) => c.name.toLowerCase() === name.toLowerCase());
    const custom: Exercise = {
      ...stamp({}),
      name,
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
    byName.set(name.toLowerCase(), custom.id);
    return custom.id;
  };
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
      const exerciseId = resolveExercise(ex.exercise);
      const pe = {
        ...stamp({}),
        programDayId: d.id,
        order,
        exerciseId,
        supersetGroup: ex.supersetGroup,
        notes: ex.notes,
        progressionRule: ex.progressionRule,
        ...(ex.alternatives?.length
          ? { alternatives: ex.alternatives.map(resolveExercise).filter((id) => id !== exerciseId) }
          : {}),
      };
      progExercises.push(pe);
      ex.sets.forEach((s, setIndex) =>
        sets.push({ ...stamp({}), programExerciseId: pe.id, setIndex, ...s }),
      );
    });
  }

  return { program, newExercises, days, progExercises, sets };
}

const TABLES = () => [
  db.programs,
  db.programDays,
  db.programExercises,
  db.programSets,
  db.exercises,
];

/** Insert a portable program tree as a new program. */
export async function insertProgramTree(
  tree: ProgramTree,
  origin: Program['origin'],
  extra: Partial<Program> = {},
): Promise<string> {
  const { program, newExercises, days, progExercises, sets } = await buildRows(tree, origin, extra);
  await db.transaction('rw', TABLES(), async () => {
    if (newExercises.length) await db.exercises.bulkAdd(newExercises);
    await db.programs.add(program);
    await db.programDays.bulkAdd(days);
    await db.programExercises.bulkAdd(progExercises);
    await db.programSets.bulkAdd(sets);
  });
  return program.id;
}

/** Rewrites a program's days, exercises and sets from a tree, keeping its id, favorite, rating and notes. */
export async function replaceProgramTree(programId: string, tree: ProgramTree): Promise<void> {
  const old = await db.programs.get(programId);
  if (!old) throw new Error('Program not found');
  const { program, newExercises, days, progExercises, sets } = await buildRows(tree, old.origin, {
    id: programId,
    createdAt: old.createdAt,
    favorite: old.favorite,
    userRating: old.userRating,
    notes: old.notes,
    seedKey: old.seedKey,
    seedOrder: old.seedOrder,
    runCopyOf: old.runCopyOf,
  });
  await db.transaction('rw', TABLES(), async () => {
    const oldDays = await db.programDays.where('programId').equals(programId).toArray();
    const oldPes = await db.programExercises
      .where('programDayId')
      .anyOf(oldDays.map((d) => d.id))
      .toArray();
    await db.programSets
      .where('programExerciseId')
      .anyOf(oldPes.map((p) => p.id))
      .delete();
    await db.programExercises.bulkDelete(oldPes.map((p) => p.id));
    await db.programDays.bulkDelete(oldDays.map((d) => d.id));
    if (newExercises.length) await db.exercises.bulkAdd(newExercises);
    await db.programs.put(program);
    await db.programDays.bulkAdd(days);
    await db.programExercises.bulkAdd(progExercises);
    await db.programSets.bulkAdd(sets);
  });
}

export { seedVersion };

/**
 * Copies a program with all its days, exercises and sets, keeping the same exercises.
 * Used to give a started program its own private copy and for Duplicate.
 */
export async function cloneProgram(
  programId: string,
  extra: Partial<Program> = {},
): Promise<string> {
  const original = await db.programs.get(programId);
  if (!original) throw new Error('Program not found');
  const t = nowIso();
  const copy: Program = {
    ...original,
    ...stamp({}),
    seedKey: undefined,
    seedOrder: undefined,
    deletedAt: null,
    createdAt: t,
    updatedAt: t,
    ...extra,
  };
  const days = await db.programDays.where('programId').equals(programId).toArray();
  const dayMap = new Map<string, string>();
  const newDays = days.map((d) => {
    const nd = { ...d, ...stamp({}), programId: copy.id };
    dayMap.set(d.id, nd.id);
    return nd;
  });
  const pes = await db.programExercises
    .where('programDayId')
    .anyOf(days.map((d) => d.id))
    .toArray();
  const peMap = new Map<string, string>();
  const newPes = pes.map((pe) => {
    const n = { ...pe, ...stamp({}), programDayId: dayMap.get(pe.programDayId) as string };
    peMap.set(pe.id, n.id);
    return n;
  });
  const sets = await db.programSets
    .where('programExerciseId')
    .anyOf(pes.map((p) => p.id))
    .toArray();
  const newSets = sets.map((st) => ({
    ...st,
    ...stamp({}),
    programExerciseId: peMap.get(st.programExerciseId) as string,
  }));
  await db.transaction(
    'rw',
    [db.programs, db.programDays, db.programExercises, db.programSets],
    async () => {
      await db.programs.add(copy);
      await db.programDays.bulkAdd(newDays);
      await db.programExercises.bulkAdd(newPes);
      await db.programSets.bulkAdd(newSets);
    },
  );
  return copy.id;
}
