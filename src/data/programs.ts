import { db } from './db';
import { cloneProgram, insertProgramTree, replaceProgramTree, settingsRepo } from './repo';
import { phaseProblems } from '../domain/builder';
import { nowIso } from './ids';
import { validateProgramTree } from './validate';
import { PROGRAM_SCHEMA_VERSION, type ProgramTree } from './programTree';
import { programFinish } from '../config';
import type {
  Exercise,
  Program,
  ProgramDay,
  ProgramExercise,
  ProgramSet,
  UserProgram,
} from './types';
import type { ProgramListItem } from '../domain/programFilter';
import { stamp } from './ids';

export async function listProgramItems(): Promise<ProgramListItem[]> {
  const [all, userPrograms] = await Promise.all([db.programs.toArray(), db.userPrograms.toArray()]);
  const programs = all.filter((p) => !p.deletedAt && !p.runCopyOf);
  // A started program runs from a private copy; count its runs against the original.
  const originalOf = new Map(
    all.filter((p) => p.runCopyOf).map((p) => [p.id, p.runCopyOf as string]),
  );
  return programs.map((p) => {
    const runs = userPrograms.filter((u) => (originalOf.get(u.programId) ?? u.programId) === p.id);
    return {
      id: p.id,
      title: p.title,
      goal: p.goal,
      level: p.level,
      equipmentTags: p.equipmentTags,
      daysPerWeek: p.daysPerWeek,
      weeks: p.weeks,
      origin: p.origin,
      favorite: p.favorite,
      userRating: p.userRating,
      createdAt: p.createdAt,
      timesRun: runs.length,
      lastUsedAt: runs.reduce<string | null>(
        (m, u) => (m === null || u.startedAt > m ? u.startedAt : m),
        null,
      ),
      seedOrder: p.seedOrder ?? 1000,
    };
  });
}

export interface DetailExercise {
  pe: ProgramExercise;
  exercise: Exercise;
  sets: ProgramSet[];
  /** Exercises the program suggests as swaps. */
  alternatives: Exercise[];
}
export interface DetailDay {
  day: ProgramDay;
  exercises: DetailExercise[];
}
export interface ProgramDetail {
  program: Program;
  days: DetailDay[];
  muscles: string[];
  equipment: string[];
}

export async function getProgramDetail(programId: string): Promise<ProgramDetail | null> {
  const program = await db.programs.get(programId);
  if (!program || program.deletedAt) return null;
  const days = (await db.programDays.where('programId').equals(programId).toArray()).sort(
    (a, b) => a.weekIndex - b.weekIndex || a.dayIndex - b.dayIndex,
  );
  const pes = await db.programExercises
    .where('programDayId')
    .anyOf(days.map((d) => d.id))
    .toArray();
  const sets = await db.programSets
    .where('programExerciseId')
    .anyOf(pes.map((p) => p.id))
    .toArray();
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const setsByPe = new Map<string, ProgramSet[]>();
  for (const s of sets)
    setsByPe.set(s.programExerciseId, [...(setsByPe.get(s.programExerciseId) ?? []), s]);
  const pesByDay = new Map<string, ProgramExercise[]>();
  for (const pe of pes)
    pesByDay.set(pe.programDayId, [...(pesByDay.get(pe.programDayId) ?? []), pe]);

  const muscles = new Set<string>();
  const equipment = new Set<string>();
  const detailDays: DetailDay[] = days.map((day) => ({
    day,
    exercises: (pesByDay.get(day.id) ?? [])
      .sort((a, b) => a.order - b.order)
      .flatMap((pe) => {
        const exercise = exercises.get(pe.exerciseId);
        if (!exercise) return [];
        exercise.primaryMuscles.forEach((m) => muscles.add(m));
        equipment.add(exercise.equipment);
        return [
          {
            pe,
            exercise,
            sets: (setsByPe.get(pe.id) ?? []).sort((a, b) => a.setIndex - b.setIndex),
            alternatives: (pe.alternatives ?? []).flatMap((id) => {
              const alt = exercises.get(id);
              return alt ? [alt] : [];
            }),
          },
        ];
      }),
  }));
  return {
    program,
    days: detailDays,
    muscles: [...muscles].sort(),
    equipment: [...equipment].sort(),
  };
}

export async function exportProgramTree(programId: string): Promise<ProgramTree | null> {
  const detail = await getProgramDetail(programId);
  if (!detail) return null;
  const { program } = detail;
  const custom = new Map<string, Exercise>();
  const keyOf = (e: Exercise): string => {
    if (e.seedKey) return e.seedKey;
    custom.set(e.name, e);
    return e.name;
  };
  const days = detail.days.map(({ day, exercises }) => ({
    weekIndex: day.weekIndex,
    dayIndex: day.dayIndex,
    name: day.name,
    ...(day.notes ? { notes: day.notes } : {}),
    exercises: exercises.map(({ pe, exercise, sets, alternatives }) => ({
      exercise: keyOf(exercise),
      ...(alternatives.length ? { alternatives: alternatives.map(keyOf) } : {}),
      supersetGroup: pe.supersetGroup,
      notes: pe.notes,
      progressionRule: pe.progressionRule,
      sets: sets.map((s) => ({
        setType: s.setType,
        repsMin: s.repsMin,
        repsMax: s.repsMax,
        loadType: s.loadType,
        loadValue: s.loadValue,
        rpeTarget: s.rpeTarget,
        restSec: s.restSec,
      })),
    })),
  }));
  const tree: ProgramTree = {
    schemaVersion: PROGRAM_SCHEMA_VERSION,
    title: program.title,
    description: program.description,
    goal: program.goal,
    level: program.level,
    equipmentTags: program.equipmentTags,
    minutesPerWorkout: program.minutesPerWorkout,
    ...(program.phases ? { phases: program.phases } : {}),
    days,
  };
  if (custom.size) {
    tree.customExercises = [...custom.values()].map((e) => ({
      name: e.name,
      primaryMuscles: e.primaryMuscles,
      secondaryMuscles: e.secondaryMuscles,
      equipment: e.equipment,
      movementPattern: e.movementPattern,
    }));
  }
  return tree;
}

export type ImportResult =
  { ok: true; tree: ProgramTree; newExercises: string[] } | { ok: false; error: string };

/** Parses and validates an exported program. Writes nothing. */
export async function parseProgramImport(text: string): Promise<ImportResult> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  const errors = validateProgramTree(raw);
  if (errors.length)
    return {
      ok: false,
      error: `This is not a valid program file: ${errors[0]}${errors.length > 1 ? ` (and ${errors.length - 1} more)` : ''}.`,
    };
  const tree = raw as ProgramTree;
  const known = await db.exercises.toArray();
  const keys = new Set([
    ...known.map((e) => e.seedKey).filter(Boolean),
    ...known.map((e) => e.name.toLowerCase()),
  ] as string[]);
  const used = new Set(tree.days.flatMap((d) => d.exercises.map((e) => e.exercise)));
  const defs = new Map((tree.customExercises ?? []).map((c) => [c.name.toLowerCase(), c]));
  const newExercises = [...used].filter((k) => !keys.has(k) && !keys.has(k.toLowerCase()));
  for (const k of newExercises)
    if (!defs.has(k.toLowerCase()))
      tree.customExercises = [
        ...(tree.customExercises ?? []),
        {
          name: k,
          primaryMuscles: [],
          secondaryMuscles: [],
          equipment: 'bodyweight',
          movementPattern: 'isolation_upper',
        },
      ];
  return { ok: true, tree, newExercises };
}

export async function importProgram(tree: ProgramTree): Promise<string> {
  return insertProgramTree({ ...tree, seedKey: undefined }, 'imported');
}

export async function duplicateProgram(programId: string): Promise<string | null> {
  const orig = await db.programs.get(programId);
  if (!orig || orig.deletedAt) return null;
  return cloneProgram(programId, {
    title: `Copy of ${orig.title}`,
    origin: 'user',
    favorite: false,
    userRating: null,
  });
}

export const setFavorite = (id: string, favorite: boolean) =>
  db.programs.update(id, { favorite, updatedAt: nowIso() });
export const setRating = (id: string, userRating: number | null) =>
  db.programs.update(id, { userRating, updatedAt: nowIso() });
export const setProgramNotes = (id: string, notes: string) =>
  db.programs.update(id, { notes, updatedAt: nowIso() });

/** Soft-deletes programs with history or seed origin (so seed updates do not bring them back); hard-deletes unused ones. */
export async function deleteProgram(id: string): Promise<'soft' | 'hard'> {
  const program = await db.programs.get(id);
  if (!program) return 'hard';
  const copies = await db.programs.filter((p) => p.runCopyOf === id).toArray();
  const runIds = [id, ...copies.map((c) => c.id)];
  const used = (await db.userPrograms.where('programId').anyOf(runIds).count()) > 0;
  if (used || program.origin === 'seed') {
    await db.transaction('rw', [db.programs, db.userPrograms], async () => {
      await db.programs.update(id, { deletedAt: nowIso() });
      const runs = await db.userPrograms.where('programId').anyOf(runIds).toArray();
      for (const r of runs)
        if (r.status === 'active')
          await db.userPrograms.update(r.id, { status: 'paused', updatedAt: nowIso() });
    });
    return 'soft';
  }
  await db.transaction(
    'rw',
    [db.programs, db.programDays, db.programExercises, db.programSets],
    async () => {
      const days = await db.programDays.where('programId').equals(id).toArray();
      const pes = await db.programExercises
        .where('programDayId')
        .anyOf(days.map((d) => d.id))
        .toArray();
      await db.programSets
        .where('programExerciseId')
        .anyOf(pes.map((p) => p.id))
        .delete();
      await db.programExercises.bulkDelete(pes.map((p) => p.id));
      await db.programDays.bulkDelete(days.map((d) => d.id));
      await db.programs.delete(id);
    },
  );
  return 'hard';
}

export interface TrainingMaxNeed {
  exercise: Exercise;
  /** Suggested training max in kg from the best recorded e1RM, or null with no history. */
  suggestedKg: number | null;
}

/** Exercises used by percent-of-max sets, with a suggestion from past records. */
export async function trainingMaxNeeds(programId: string): Promise<TrainingMaxNeed[]> {
  const detail = await getProgramDetail(programId);
  if (!detail) return [];
  const need = new Map<string, Exercise>();
  for (const d of detail.days)
    for (const e of d.exercises)
      if (e.sets.some((s) => s.loadType === 'pct1rm')) need.set(e.exercise.id, e.exercise);
  const out: TrainingMaxNeed[] = [];
  for (const exercise of need.values()) {
    const recs = await db.personalRecords
      .where('[exerciseId+recordType+repCount]')
      .equals([exercise.id, 'e1rm', 0])
      .toArray();
    const best = recs.reduce<number | null>(
      (m, r) => (m === null || r.valueKg > m ? r.valueKg : m),
      null,
    );
    out.push({
      exercise,
      suggestedKg: best === null ? null : best * programFinish.trainingMaxFromE1rm,
    });
  }
  return out;
}

/** Starts a program. It runs from a private copy so editing a run never changes the library program. */
export async function startProgram(
  programId: string,
  trainingMaxes: Record<string, number>,
): Promise<string> {
  const detail = await getProgramDetail(programId);
  if (!detail) throw new Error('Program not found');
  const hasRules = detail.days.some((d) =>
    d.exercises.some((e) => e.pe.progressionRule.type !== 'none'),
  );
  // Starting a program that is already running replaces the old run.
  const oldCopies = await db.programs.filter((p) => p.runCopyOf === programId).toArray();
  const running = await db.userPrograms
    .where('programId')
    .anyOf(oldCopies.map((c) => c.id))
    .filter((u) => u.status === 'active')
    .toArray();
  for (const r of running)
    await db.userPrograms.update(r.id, { status: 'paused', updatedAt: nowIso() });
  const copyId = await cloneProgram(programId, {
    runCopyOf: programId,
    favorite: false,
    userRating: null,
  });
  const up: UserProgram = {
    ...stamp({}),
    programId: copyId,
    startedAt: nowIso(),
    currentWeek: 0,
    currentDay: 0,
    status: 'active',
    trainingMaxes,
    autoProgression: hasRules,
  };
  await db.userPrograms.add(up);
  return up.id;
}

const LOWER_PATTERNS = new Set(['squat', 'hinge', 'lunge']);

/** The shared program a run came from (runs use a private copy). */
export async function originalProgramId(programId: string): Promise<string> {
  const p = await db.programs.get(programId);
  return p?.runCopyOf ?? programId;
}

/** Starts the program again with training maxes raised by the configured amounts. */
export async function startNextCycle(userProgramId: string): Promise<string> {
  const up = await db.userPrograms.get(userProgramId);
  if (!up) throw new Error('Program run not found');
  const settings = await settingsRepo.get();
  const bumped: Record<string, number> = {};
  for (const [exerciseId, kg] of Object.entries(up.trainingMaxes)) {
    const ex = await db.exercises.get(exerciseId);
    const bump =
      ex && LOWER_PATTERNS.has(ex.movementPattern)
        ? (settings.incrementLowerKg ?? programFinish.lowerBumpKg)
        : (settings.incrementUpperKg ?? programFinish.upperBumpKg);
    bumped[exerciseId] = kg + bump;
  }
  return startProgram(await originalProgramId(up.programId), bumped);
}

/** Saves a program from the builder or generator. A null id creates a new program; otherwise it is rewritten in place. */
export async function saveBuiltProgram(
  programId: string | null,
  tree: ProgramTree,
): Promise<string> {
  const errors = [...validateProgramTree(tree), ...phaseProblems(tree)];
  if (errors.length > 0) throw new Error(errors.slice(0, 3).join('. '));
  if (programId === null) return insertProgramTree(tree, 'user');
  await replaceProgramTree(programId, tree);
  return programId;
}

/** Saves a generated tree as a program in Mine. */
export async function saveGeneratedProgram(tree: ProgramTree): Promise<string> {
  const errors = validateProgramTree(tree);
  if (errors.length > 0) throw new Error(errors.slice(0, 3).join('. '));
  return insertProgramTree(tree, 'generated');
}
