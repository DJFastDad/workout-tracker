import { db } from './db';
import { newId, nowIso, stamp } from './ids';
import { settingsRepo } from './repo';
import { getProgramDetail } from './programs';
import { completedSetsFor, effectiveLoadKg, isDone, rebuildExercise } from './derived';
import {
  advancePosition,
  dropWeight,
  prefill,
  previousFor,
  summarizeWorkout,
  type PrevSet,
} from '../domain/logger';
import { roundForEquipment, targetWeightKg, type LoadContext } from '../domain/loads';
import { warmup as warmupCfg } from '../config';
import { warmupSets } from '../domain/warmup';
import { suggest, type PastSession } from '../domain/progression';
import { e1rmOfSet } from '../domain/records';
import { countsAsWorking } from '../domain/volume';
import type {
  Exercise,
  LoggedSet,
  ProgramSet,
  ProgressionRule,
  SetType,
  Settings,
  UserProgram,
  Workout,
  WorkoutExercise,
} from './types';

const NO_RULE: ProgressionRule = { type: 'none' };
const LOWER = new Set(['squat', 'hinge', 'lunge']);

export interface WorkoutCard {
  we: WorkoutExercise;
  exercise: Exercise;
  sets: LoggedSet[];
  previous: PrevSet[];
}
export interface WorkoutView {
  workout: Workout;
  cards: WorkoutCard[];
}

export const getOpenWorkout = () =>
  db.workouts.filter((w) => w.endedAt === null && !w.deletedAt).first();

async function loadCtx(
  settings: Settings,
  exercise: Exercise,
  trainingMaxKg?: number,
): Promise<LoadContext> {
  return {
    equipment: exercise.equipment,
    barKg: settings.defaultBarKg,
    inventory: settings.plateInventory.map((p) => ({ weight: p.kg, count: p.count })),
    trainingMaxKg,
    unit: settings.unit,
  };
}

/** Last session's sets for an exercise, from workouts other than `excludeWorkoutId`. */
export async function previousSets(
  exerciseId: string,
  excludeWorkoutId: string,
): Promise<PrevSet[]> {
  const all = await completedSetsFor(exerciseId);
  const others = all.filter((s) => s.workoutId !== excludeWorkoutId);
  if (others.length === 0) return [];
  const lastWorkout = others[others.length - 1].workoutId;
  return others
    .filter((s) => s.workoutId === lastWorkout)
    .sort((a, b) => a.setIndex - b.setIndex)
    .map((s) => ({ setType: s.setType, weightKg: s.weightKg, reps: s.reps }));
}

async function pastSessions(exerciseId: string, excludeWorkoutId: string): Promise<PastSession[]> {
  const all = (await completedSetsFor(exerciseId)).filter(
    (s) => s.workoutId !== excludeWorkoutId && countsAsWorking(s.setType),
  );
  const byWorkout = new Map<string, { at: string; sets: PastSession['sets'] }>();
  for (const s of all) {
    const e = byWorkout.get(s.workoutId) ?? { at: s.completedAt, sets: [] };
    e.sets.push({ weightKg: s.weightKg, reps: s.reps, rpe: s.rpe });
    e.at = s.completedAt > e.at ? s.completedAt : e.at;
    byWorkout.set(s.workoutId, e);
  }
  return [...byWorkout.values()]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6)
    .map((v) => ({ sets: v.sets }));
}

export async function startQuickWorkout(): Promise<string> {
  const open = await getOpenWorkout();
  if (open) return open.id;
  const w: Workout = {
    ...stamp({}),
    userProgramId: null,
    programDayId: null,
    name: 'Quick workout',
    startedAt: nowIso(),
    endedAt: null,
    notes: '',
  };
  await db.workouts.add(w);
  return w.id;
}

/** Creates (or returns the open) workout for the user's current program day. */
export async function startWorkoutFromProgram(userProgramId: string): Promise<string> {
  const open = await db.workouts.filter((w) => w.endedAt === null && !w.deletedAt).toArray();
  const existing = open.find((w) => w.userProgramId === userProgramId);
  if (existing) return existing.id;
  if (open.length > 0) return open[0].id;

  const up = await db.userPrograms.get(userProgramId);
  if (!up) throw new Error('Program run not found');
  const detail = await getProgramDetail(up.programId);
  if (!detail) throw new Error('Program not found');
  const day = detail.days.find(
    (d) => d.day.weekIndex === up.currentWeek && d.day.dayIndex === up.currentDay,
  );
  if (!day) throw new Error('No workout planned for this day');
  const settings = await settingsRepo.get();

  const workout: Workout = {
    ...stamp({}),
    userProgramId,
    programDayId: day.day.id,
    weekIndex: up.currentWeek,
    dayIndex: up.currentDay,
    name: day.day.name,
    startedAt: nowIso(),
    endedAt: null,
    notes: '',
  };
  const wes: WorkoutExercise[] = [];
  const sets: LoggedSet[] = [];
  for (const [i, item] of day.exercises.entries()) {
    const { pe, exercise } = item;
    const we: WorkoutExercise = {
      ...stamp({}),
      workoutId: workout.id,
      exerciseId: exercise.id,
      order: i,
      supersetGroup: pe.supersetGroup,
      swappedFromExerciseId: null,
      notes: pe.notes,
      programExerciseId: pe.id,
      progressionRule: pe.progressionRule,
      progressionNote: null,
    };
    const ctx = await loadCtx(settings, exercise, up.trainingMaxes[exercise.id]);
    const prev = await previousSets(exercise.id, workout.id);
    const working = item.sets.filter((s) => countsAsWorking(s.setType));
    let suggestion: { weightKg: number; reps: number } | null = null;
    if (up.autoProgression && pe.progressionRule.type !== 'none' && working.length > 0) {
      const history = await pastSessions(exercise.id, workout.id);
      const s = suggest({
        rule: pe.progressionRule,
        target: {
          sets: working.length,
          repsMin: working[0].repsMin,
          repsMax: working[0].repsMax,
          rpe: working[0].rpeTarget,
        },
        history,
        lowerBody: LOWER.has(exercise.movementPattern),
        defaultIncrements: {
          upperKg: settings.incrementUpperKg,
          lowerKg: settings.incrementLowerKg,
        },
        round: (kg) => roundForEquipment(kg, ctx),
      });
      if (s) {
        suggestion = s;
        we.progressionNote = s.reason;
      }
    }
    const types = item.sets.map((s) => s.setType);
    item.sets.forEach((ps: ProgramSet, idx) => {
      const pool = prev.filter((p) => (p.setType === 'warmup') === (ps.setType === 'warmup'));
      const ordinal = types
        .slice(0, idx)
        .filter((t) => (t === 'warmup') === (ps.setType === 'warmup')).length;
      const p = pool[ordinal] ?? null;
      const isWork = countsAsWorking(ps.setType);
      const pf = prefill({
        repsMin: ps.repsMin,
        repsMax: ps.repsMax,
        targetKg: targetWeightKg(ps, ctx),
        previous: p,
        suggestion: isWork ? suggestion : null,
      });
      sets.push({
        ...stamp({}),
        workoutExerciseId: we.id,
        exerciseId: exercise.id,
        workoutId: workout.id,
        setIndex: idx,
        setType: ps.setType,
        weightKg: pf.weightKg,
        reps: pf.reps,
        rpe: null,
        rir: null,
        completedAt: null,
        isPr: false,
        e1rmKg: null,
        restSec: ps.restSec,
        targetRepsMin: ps.repsMin,
        targetRepsMax: ps.repsMax,
        targetRpe: ps.rpeTarget,
      });
    });
    wes.push(we);
  }
  await db.transaction('rw', [db.workouts, db.workoutExercises, db.loggedSets], async () => {
    await db.workouts.add(workout);
    await db.workoutExercises.bulkAdd(wes);
    await db.loggedSets.bulkAdd(sets);
  });
  return workout.id;
}

export async function loadWorkout(id: string): Promise<WorkoutView | null> {
  const workout = await db.workouts.get(id);
  if (!workout) return null;
  const wes = (await db.workoutExercises.where('workoutId').equals(id).toArray()).sort(
    (a, b) => a.order - b.order,
  );
  const sets = await db.loggedSets.where('workoutId').equals(id).toArray();
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const cards: WorkoutCard[] = [];
  for (const we of wes) {
    const exercise = exercises.get(we.exerciseId);
    if (!exercise) continue;
    cards.push({
      we,
      exercise,
      sets: sets
        .filter((s) => s.workoutExerciseId === we.id)
        .sort((a, b) => a.setIndex - b.setIndex),
      previous: await previousSets(we.exerciseId, id),
    });
  }
  return { workout, cards };
}

export class WorkoutError extends Error {}

export interface CompleteResult {
  set: LoggedSet;
  prs: string[];
  restSec: number;
}

async function exerciseOf(id: string): Promise<Exercise> {
  const e = await db.exercises.get(id);
  if (!e) throw new WorkoutError('Exercise not found');
  return e;
}

export async function completeSet(setId: string): Promise<CompleteResult> {
  const s = await db.loggedSets.get(setId);
  if (!s) throw new WorkoutError('Set not found');
  const exercise = await exerciseOf(s.exerciseId);
  const settings = await settingsRepo.get();
  const bw = exercise.equipment === 'bodyweight';
  if (!bw && s.weightKg <= 0) throw new WorkoutError('Enter a weight first');
  if (s.reps <= 0) throw new WorkoutError('Enter the reps first');
  const bodyweightKg = bw ? (settings.bodyweightKg ?? null) : null;
  const done: LoggedSet = { ...s, completedAt: nowIso(), bodyweightKg, updatedAt: nowIso() };
  done.e1rmKg = e1rmOfSet({
    weightKg: effectiveLoadKg(done, exercise),
    reps: done.reps,
    rir: done.rir,
  });
  await db.loggedSets.put(done);
  await rebuildExercise(s.exerciseId);
  const fresh = (await db.loggedSets.get(setId)) as LoggedSet;
  const prs = fresh.isPr
    ? (await db.personalRecords.filter((r) => r.loggedSetId === setId).toArray()).map(
        (r) => r.recordType,
      )
    : [];
  return { set: fresh, prs, restSec: s.restSec ?? settings.defaultRestSec };
}

export async function uncompleteSet(setId: string): Promise<void> {
  const s = await db.loggedSets.get(setId);
  if (!s) return;
  await db.loggedSets.update(setId, {
    completedAt: null,
    isPr: false,
    e1rmKg: null,
    updatedAt: nowIso(),
  });
  await rebuildExercise(s.exerciseId);
}

/** Edits a set. When weight changes on a planned set, later planned sets that still hold the old weight follow. */
type SetPatch = Partial<Pick<LoggedSet, 'weightKg' | 'reps' | 'rpe' | 'rir' | 'setType'>>;

// Edits run one after another. The on-screen keypad can fire several in quick succession, and the
// "carry the weight to later sets" rule below reads the stored value, so overlapping edits would miss it.
let setEdits: Promise<unknown> = Promise.resolve();
export function updateSet(setId: string, patch: SetPatch): Promise<void> {
  const run = setEdits.then(() => applySetEdit(setId, patch));
  setEdits = run.catch(() => undefined);
  return run;
}

async function applySetEdit(setId: string, patch: SetPatch): Promise<void> {
  const s = await db.loggedSets.get(setId);
  if (!s) return;
  await db.transaction('rw', [db.loggedSets], async () => {
    await db.loggedSets.update(setId, { ...patch, updatedAt: nowIso() });
    if (patch.weightKg !== undefined && s.completedAt === null && patch.weightKg !== s.weightKg) {
      const later = await db.loggedSets
        .where('workoutExerciseId')
        .equals(s.workoutExerciseId)
        .toArray();
      for (const l of later) {
        if (l.setIndex > s.setIndex && l.completedAt === null && l.weightKg === s.weightKg)
          await db.loggedSets.update(l.id, { weightKg: patch.weightKg, updatedAt: nowIso() });
      }
    }
  });
  if (s.completedAt !== null) await rebuildExercise(s.exerciseId);
}

export async function changeSetType(setId: string, setType: SetType): Promise<void> {
  await updateSet(setId, { setType });
}

export async function addSet(workoutExerciseId: string, drop = false): Promise<LoggedSet> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) throw new WorkoutError('Exercise not found');
  const exercise = await exerciseOf(we.exerciseId);
  const settings = await settingsRepo.get();
  const sets = (
    await db.loggedSets.where('workoutExerciseId').equals(workoutExerciseId).toArray()
  ).sort((a, b) => a.setIndex - b.setIndex);
  const last = sets[sets.length - 1];
  const ctx = await loadCtx(settings, exercise);
  const prev = await previousSets(we.exerciseId, we.workoutId);
  const row: LoggedSet = {
    ...stamp({}),
    workoutExerciseId,
    exerciseId: we.exerciseId,
    workoutId: we.workoutId,
    setIndex: sets.length,
    setType: drop
      ? 'drop'
      : last && last.setType === 'warmup'
        ? 'working'
        : (last?.setType ?? 'working'),
    weightKg: last?.weightKg ?? prev[0]?.weightKg ?? 0,
    reps: last?.reps ?? prev[0]?.reps ?? 8,
    rpe: null,
    rir: null,
    completedAt: null,
    isPr: false,
    e1rmKg: null,
    restSec: last?.restSec ?? null,
    targetRepsMin: last?.targetRepsMin,
    targetRepsMax: last?.targetRepsMax,
    targetRpe: last?.targetRpe,
  };
  if (drop && last) row.weightKg = dropWeight(last.weightKg, (kg) => roundForEquipment(kg, ctx));
  if (row.setType === 'failure' || row.setType === 'drop') row.setType = drop ? 'drop' : 'working';
  await db.loggedSets.add(row);
  return row;
}

export async function deleteSet(setId: string): Promise<void> {
  const s = await db.loggedSets.get(setId);
  if (!s) return;
  await db.loggedSets.delete(setId);
  const rest = (
    await db.loggedSets.where('workoutExerciseId').equals(s.workoutExerciseId).toArray()
  ).sort((a, b) => a.setIndex - b.setIndex);
  for (const [i, r] of rest.entries())
    if (r.setIndex !== i) await db.loggedSets.update(r.id, { setIndex: i });
  if (s.completedAt !== null) await rebuildExercise(s.exerciseId);
}

// ---- exercises within a workout ----

/** Keeps group numbers contiguous and drops groups of one. */
export function normalizeGroups<T extends { order: number; supersetGroup: number | null }>(
  items: T[],
): T[] {
  const sorted = [...items].sort((a, b) => a.order - b.order);
  const counts = new Map<number, number>();
  for (const i of sorted)
    if (i.supersetGroup !== null)
      counts.set(i.supersetGroup, (counts.get(i.supersetGroup) ?? 0) + 1);
  const remap = new Map<number, number>();
  return sorted.map((i, idx) => {
    let g = i.supersetGroup;
    if (g !== null && (counts.get(g) ?? 0) < 2) g = null;
    if (g !== null) {
      if (!remap.has(g)) remap.set(g, remap.size + 1);
      g = remap.get(g) as number;
    }
    return { ...i, order: idx, supersetGroup: g };
  });
}

async function saveOrder(
  workoutId: string,
  mutate: (list: WorkoutExercise[]) => WorkoutExercise[],
) {
  const list = await db.workoutExercises.where('workoutId').equals(workoutId).toArray();
  const next = normalizeGroups(mutate(list.sort((a, b) => a.order - b.order)));
  await db.workoutExercises.bulkPut(next.map((w) => ({ ...w, updatedAt: nowIso() })));
}

export async function addExercise(workoutId: string, exerciseId: string): Promise<string> {
  const exercise = await exerciseOf(exerciseId);
  const settings = await settingsRepo.get();
  const list = await db.workoutExercises.where('workoutId').equals(workoutId).toArray();
  const we: WorkoutExercise = {
    ...stamp({}),
    workoutId,
    exerciseId,
    order: list.length,
    supersetGroup: null,
    swappedFromExerciseId: null,
    notes: '',
    programExerciseId: null,
    progressionRule: NO_RULE,
    progressionNote: null,
  };
  const prev = await previousSets(exerciseId, workoutId);
  const n = prev.filter((p) => p.setType !== 'warmup').length || 3;
  const sets: LoggedSet[] = Array.from({ length: n }, (_, i) => {
    const p = prev.filter((x) => x.setType !== 'warmup')[i] ?? prev[0];
    return {
      ...stamp({}),
      workoutExerciseId: we.id,
      exerciseId,
      workoutId,
      setIndex: i,
      setType: 'working' as SetType,
      weightKg: p?.weightKg ?? 0,
      reps: p?.reps ?? 8,
      rpe: null,
      rir: null,
      completedAt: null,
      isPr: false,
      e1rmKg: null,
      restSec: settings.defaultRestSec,
    };
  });
  void exercise;
  await db.transaction('rw', [db.workoutExercises, db.loggedSets], async () => {
    await db.workoutExercises.add(we);
    await db.loggedSets.bulkAdd(sets);
  });
  return we.id;
}

export async function deleteExercise(workoutExerciseId: string): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  const sets = await db.loggedSets.where('workoutExerciseId').equals(workoutExerciseId).toArray();
  await db.transaction('rw', [db.workoutExercises, db.loggedSets], async () => {
    await db.loggedSets.bulkDelete(sets.map((s) => s.id));
    await db.workoutExercises.delete(workoutExerciseId);
  });
  await saveOrder(we.workoutId, (l) => l);
  if (sets.some(isDone)) await rebuildExercise(we.exerciseId);
}

export async function moveExercise(workoutExerciseId: string, dir: -1 | 1): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  await saveOrder(we.workoutId, (list) => {
    const i = list.findIndex((w) => w.id === workoutExerciseId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const copy = [...list];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy.map((w, k) => ({ ...w, order: k }));
  });
}

/** Pairs this exercise with the one below it (or joins that one's superset). */
export async function makeSuperset(workoutExerciseId: string): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  await saveOrder(we.workoutId, (list) => {
    const i = list.findIndex((w) => w.id === workoutExerciseId);
    const next = list[i + 1];
    if (i < 0 || !next) return list;
    const group =
      we.supersetGroup ??
      next.supersetGroup ??
      Math.max(0, ...list.map((w) => w.supersetGroup ?? 0)) + 1;
    return list.map((w) =>
      w.id === we.id || w.id === next.id ? { ...w, supersetGroup: group } : w,
    );
  });
}

export async function removeSuperset(workoutExerciseId: string): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  await saveOrder(we.workoutId, (list) =>
    list.map((w) => (w.id === workoutExerciseId ? { ...w, supersetGroup: null } : w)),
  );
}

export async function setExerciseNotes(workoutExerciseId: string, notes: string): Promise<void> {
  await db.workoutExercises.update(workoutExerciseId, { notes, updatedAt: nowIso() });
}

export async function setWorkoutNotes(workoutId: string, notes: string): Promise<void> {
  await db.workouts.update(workoutId, { notes, updatedAt: nowIso() });
}

export type Scope = 'today' | 'future';

/** Applies an exercise-level change to the program copy for this and later weeks on the same day slot. */
async function futureProgramExercises(w: Workout, programExerciseId: string) {
  if (!w.userProgramId || w.weekIndex === undefined || w.dayIndex === undefined) return [];
  const up = await db.userPrograms.get(w.userProgramId);
  if (!up) return [];
  const days = (await db.programDays.where('programId').equals(up.programId).toArray()).filter(
    (d) => d.dayIndex === w.dayIndex && d.weekIndex >= (w.weekIndex as number),
  );
  const origin = await db.programExercises.get(programExerciseId);
  if (!origin) return [];
  const pes = await db.programExercises
    .where('programDayId')
    .anyOf(days.map((d) => d.id))
    .toArray();
  return pes.filter((p) => p.exerciseId === origin.exerciseId);
}

/**
 * Swaps the exercise. Planned sets move to the new exercise; sets already done stay with the old one.
 * With scope "future" the program copy changes for this and later weeks.
 */
export async function swapExercise(
  workoutExerciseId: string,
  newExerciseId: string,
  scope: Scope = 'today',
): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) throw new WorkoutError('Exercise not found');
  const w = await db.workouts.get(we.workoutId);
  if (!w) return;
  const oldId = we.exerciseId;
  if (oldId === newExerciseId) return;
  const sets = await db.loggedSets.where('workoutExerciseId').equals(workoutExerciseId).toArray();
  const doneSets = sets.filter(isDone);
  const planned = sets.filter((s) => !isDone(s));
  const prev = await previousSets(newExerciseId, w.id);
  const futurePes =
    scope === 'future' && we.programExerciseId
      ? await futureProgramExercises(w, we.programExerciseId)
      : [];

  await db.transaction(
    'rw',
    [db.workoutExercises, db.loggedSets, db.programExercises],
    async () => {
      let targetWe = we;
      if (doneSets.length === 0) {
        await db.workoutExercises.update(we.id, {
          exerciseId: newExerciseId,
          swappedFromExerciseId: oldId,
          progressionNote: null,
          updatedAt: nowIso(),
        });
      } else {
        targetWe = {
          ...stamp({}),
          workoutId: w.id,
          exerciseId: newExerciseId,
          order: we.order + 0.5,
          supersetGroup: we.supersetGroup,
          swappedFromExerciseId: oldId,
          notes: '',
          programExerciseId: we.programExerciseId ?? null,
          progressionRule: we.progressionRule ?? NO_RULE,
          progressionNote: null,
        };
        await db.workoutExercises.add(targetWe);
      }
      for (const [i, s] of planned.entries()) {
        const p = prev.filter((x) => x.setType !== 'warmup')[i] ?? prev[0];
        await db.loggedSets.update(s.id, {
          exerciseId: newExerciseId,
          workoutExerciseId: targetWe.id,
          setIndex: doneSets.length === 0 ? s.setIndex : i,
          weightKg: p && s.setType !== 'warmup' ? p.weightKg : 0,
          updatedAt: nowIso(),
        });
      }
      for (const pe of futurePes)
        await db.programExercises.update(pe.id, {
          exerciseId: newExerciseId,
          updatedAt: nowIso(),
        });
    },
  );
  await saveOrder(w.id, (l) => l);
}

/** Removes an exercise from this and later weeks of the program copy as well as today. */
export async function deleteExerciseScoped(workoutExerciseId: string, scope: Scope): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  const w = await db.workouts.get(we.workoutId);
  if (scope === 'future' && w && we.programExerciseId) {
    for (const pe of await futureProgramExercises(w, we.programExerciseId)) {
      const sets = await db.programSets.where('programExerciseId').equals(pe.id).toArray();
      await db.programSets.bulkDelete(sets.map((s) => s.id));
      await db.programExercises.delete(pe.id);
    }
  }
  await deleteExercise(workoutExerciseId);
}

/** Adds an exercise to this and later weeks of the program copy, with three sets of the exercise's last reps. */
export async function addExerciseToFuture(workoutId: string, exerciseId: string): Promise<void> {
  const w = await db.workouts.get(workoutId);
  if (!w || !w.userProgramId || w.weekIndex === undefined || w.dayIndex === undefined) return;
  const up = await db.userPrograms.get(w.userProgramId);
  if (!up) return;
  const days = (await db.programDays.where('programId').equals(up.programId).toArray()).filter(
    (d) => d.dayIndex === w.dayIndex && d.weekIndex >= (w.weekIndex as number),
  );
  const settings = await settingsRepo.get();
  for (const d of days) {
    const existing = await db.programExercises.where('programDayId').equals(d.id).toArray();
    const pe = {
      ...stamp({}),
      programDayId: d.id,
      order: existing.length,
      exerciseId,
      supersetGroup: null,
      notes: '',
      progressionRule: NO_RULE,
    };
    await db.programExercises.add(pe);
    await db.programSets.bulkAdd(
      [0, 1, 2].map((i) => ({
        ...stamp({}),
        programExerciseId: pe.id,
        setIndex: i,
        setType: 'working' as SetType,
        repsMin: 8,
        repsMax: 12,
        loadType: 'absolute' as const,
        loadValue: null,
        rpeTarget: null,
        restSec: settings.defaultRestSec,
      })),
    );
  }
}

// ---- finishing ----

export interface FinishResult {
  discarded: boolean;
  programDone: boolean;
  userProgram: UserProgram | null;
}

export async function finishWorkout(workoutId: string): Promise<FinishResult> {
  const w = await db.workouts.get(workoutId);
  if (!w) throw new WorkoutError('Workout not found');
  const sets = await db.loggedSets.where('workoutId').equals(workoutId).toArray();
  const done = sets.filter(isDone);
  if (done.length === 0) {
    await db.transaction('rw', [db.workouts, db.workoutExercises, db.loggedSets], async () => {
      await db.loggedSets.where('workoutId').equals(workoutId).delete();
      await db.workoutExercises.where('workoutId').equals(workoutId).delete();
      await db.workouts.delete(workoutId);
    });
    return { discarded: true, programDone: false, userProgram: null };
  }
  const planned = sets.filter((s) => !isDone(s));
  await db.loggedSets.bulkDelete(planned.map((s) => s.id));
  const wes = await db.workoutExercises.where('workoutId').equals(workoutId).toArray();
  const keep = new Set(done.map((s) => s.workoutExerciseId));
  await db.workoutExercises.bulkDelete(wes.filter((x) => !keep.has(x.id)).map((x) => x.id));
  // Re-index sets so later edits stay tidy.
  for (const we of wes.filter((x) => keep.has(x.id))) {
    const rows = done
      .filter((s) => s.workoutExerciseId === we.id)
      .sort((a, b) => a.setIndex - b.setIndex);
    for (const [i, r] of rows.entries())
      if (r.setIndex !== i) await db.loggedSets.update(r.id, { setIndex: i });
  }
  await saveOrder(workoutId, (l) => l.filter((x) => keep.has(x.id)));
  await db.workouts.update(workoutId, { endedAt: nowIso(), updatedAt: nowIso() });
  await db.weeklyReports.clear();

  let programDone = false;
  let userProgram: UserProgram | null = null;
  if (w.userProgramId) {
    const up = await db.userPrograms.get(w.userProgramId);
    const prog = up ? await db.programs.get(up.programId) : null;
    if (
      up &&
      prog &&
      up.status === 'active' &&
      w.weekIndex === up.currentWeek &&
      w.dayIndex === up.currentDay
    ) {
      const next = advancePosition(
        { week: up.currentWeek, day: up.currentDay },
        prog.daysPerWeek,
        prog.weeks,
      );
      await db.userPrograms.update(up.id, {
        currentWeek: next.week,
        currentDay: next.day,
        status: next.done ? 'done' : 'active',
        updatedAt: nowIso(),
      });
      programDone = next.done;
    }
    userProgram = (await db.userPrograms.get(w.userProgramId)) ?? null;
  }
  return { discarded: false, programDone, userProgram };
}

export async function discardWorkout(workoutId: string): Promise<void> {
  const sets = await db.loggedSets.where('workoutId').equals(workoutId).toArray();
  const exIds = [...new Set(sets.filter(isDone).map((s) => s.exerciseId))];
  await db.transaction('rw', [db.workouts, db.workoutExercises, db.loggedSets], async () => {
    await db.loggedSets.where('workoutId').equals(workoutId).delete();
    await db.workoutExercises.where('workoutId').equals(workoutId).delete();
    await db.workouts.delete(workoutId);
  });
  for (const id of exIds) await rebuildExercise(id);
}

export async function workoutSummary(workoutId: string) {
  const w = await db.workouts.get(workoutId);
  if (!w) return null;
  const sets = (await db.loggedSets.where('workoutId').equals(workoutId).toArray()).filter(isDone);
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  return summarizeWorkout(
    sets.map((s) => ({
      setType: s.setType,
      weightKg: s.weightKg,
      reps: s.reps,
      isPr: s.isPr,
      primary: exercises.get(s.exerciseId)?.primaryMuscles ?? [],
      secondary: exercises.get(s.exerciseId)?.secondaryMuscles ?? [],
    })),
    w.startedAt,
    w.endedAt ?? nowIso(),
  );
}

void newId;

/** Adds warm-up sets above the first working set. Returns how many were added (0 if none were needed). */
export async function addWarmups(workoutExerciseId: string): Promise<number> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) throw new WorkoutError('Exercise not found');
  const exercise = await exerciseOf(we.exerciseId);
  const settings = await settingsRepo.get();
  const sets = (
    await db.loggedSets.where('workoutExerciseId').equals(workoutExerciseId).toArray()
  ).sort((a, b) => a.setIndex - b.setIndex);
  if (sets.some((s) => s.setType === 'warmup'))
    throw new WorkoutError('Warm-up sets are already there');
  const first = sets.find((s) => countsAsWorking(s.setType));
  if (!first || first.weightKg <= 0) throw new WorkoutError('Set a working weight first');
  const ctx = await loadCtx(settings, exercise);
  const bar = exercise.equipment === 'barbell' ? settings.defaultBarKg : 0;
  const ws = warmupSets(first.weightKg, (kg) => roundForEquipment(kg, ctx), bar);
  if (ws.length === 0) return 0;
  const rows: LoggedSet[] = ws.map((w, i) => ({
    ...stamp({}),
    workoutExerciseId,
    exerciseId: we.exerciseId,
    workoutId: we.workoutId,
    setIndex: i,
    setType: 'warmup' as SetType,
    weightKg: w.weight,
    reps: w.reps,
    rpe: null,
    rir: null,
    completedAt: null,
    isPr: false,
    e1rmKg: null,
    restSec: warmupCfg.restSec,
  }));
  await db.transaction('rw', [db.loggedSets], async () => {
    for (const s of sets) await db.loggedSets.update(s.id, { setIndex: s.setIndex + rows.length });
    await db.loggedSets.bulkAdd(rows);
  });
  return rows.length;
}

export async function setAutoProgression(userProgramId: string, on: boolean): Promise<void> {
  await db.userPrograms.update(userProgramId, { autoProgression: on, updatedAt: nowIso() });
}

/**
 * One-tap override of an auto progression suggestion: planned working sets go back to what you
 * did last session. Nothing is remembered about the override, so the next suggestion is based
 * only on what you actually log.
 */
export async function resetToLastSession(workoutExerciseId: string): Promise<void> {
  const we = await db.workoutExercises.get(workoutExerciseId);
  if (!we) return;
  const prev = await previousSets(we.exerciseId, we.workoutId);
  const sets = (
    await db.loggedSets.where('workoutExerciseId').equals(workoutExerciseId).toArray()
  ).sort((a, b) => a.setIndex - b.setIndex);
  const types = sets.map((s) => s.setType);
  await db.transaction('rw', [db.loggedSets, db.workoutExercises], async () => {
    for (const [i, s] of sets.entries()) {
      if (s.completedAt !== null) continue;
      const p = previousFor(prev, types, i);
      if (p)
        await db.loggedSets.update(s.id, {
          weightKg: p.weightKg,
          reps: p.reps,
          updatedAt: nowIso(),
        });
    }
    await db.workoutExercises.update(workoutExerciseId, {
      progressionNote: null,
      updatedAt: nowIso(),
    });
  });
}
