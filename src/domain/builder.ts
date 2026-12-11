import type { ProgramTree, TreeDay, TreeExercise, TreeSet } from '../data/programTree';
import { PROGRAM_SCHEMA_VERSION } from '../data/programTree';
import { builder as cfg } from '../config';

/** Every function returns a new tree; the input is never changed. */

const clone = <T>(v: T): T => structuredClone(v);

export const weekCount = (t: ProgramTree): number =>
  Math.max(0, ...t.days.map((d) => d.weekIndex + 1));
export const dayCount = (t: ProgramTree): number =>
  Math.max(0, ...t.days.map((d) => d.dayIndex + 1));

export const findDay = (t: ProgramTree, week: number, day: number): TreeDay | undefined =>
  t.days.find((d) => d.weekIndex === week && d.dayIndex === day);

const sorted = (days: TreeDay[]): TreeDay[] =>
  [...days].sort((a, b) => a.weekIndex - b.weekIndex || a.dayIndex - b.dayIndex);

export function defaultSet(over: Partial<TreeSet> = {}): TreeSet {
  return {
    setType: 'working',
    repsMin: cfg.defaultRepsMin,
    repsMax: cfg.defaultRepsMax,
    loadType: 'absolute',
    loadValue: null,
    rpeTarget: null,
    restSec: cfg.defaultRestSec,
    ...over,
  };
}

export function newExercise(exercise: string): TreeExercise {
  return {
    exercise,
    supersetGroup: null,
    notes: '',
    progressionRule: { type: 'none' },
    sets: Array.from({ length: cfg.defaultSets }, () => defaultSet()),
  };
}

export function emptyTree(): ProgramTree {
  return {
    schemaVersion: PROGRAM_SCHEMA_VERSION,
    title: '',
    description: '',
    goal: 'general',
    level: 'beginner',
    equipmentTags: [],
    minutesPerWorkout: cfg.defaultMinutes,
    days: [{ weekIndex: 0, dayIndex: 0, name: 'Day 1', exercises: [] }],
  };
}

const reindex = (days: TreeDay[]): TreeDay[] => sorted(days);

// ---- days (a day slot exists in every week, so weeks always line up) ----

export function addDay(t: ProgramTree, name?: string): ProgramTree {
  const next = dayCount(t);
  const weeks = weekCount(t);
  const days = [...clone(t.days)];
  for (let w = 0; w < weeks; w++)
    days.push({ weekIndex: w, dayIndex: next, name: name ?? `Day ${next + 1}`, exercises: [] });
  return { ...t, days: reindex(days) };
}

export function removeDay(t: ProgramTree, dayIndex: number): ProgramTree {
  if (dayCount(t) <= 1) return t;
  const days = clone(t.days)
    .filter((d) => d.dayIndex !== dayIndex)
    .map((d) => (d.dayIndex > dayIndex ? { ...d, dayIndex: d.dayIndex - 1 } : d));
  return { ...t, days: reindex(days) };
}

/** Inserts a copy right after the given day slot, in every week (each week copies its own day). */
export function duplicateDay(t: ProgramTree, dayIndex: number): ProgramTree {
  const out: TreeDay[] = [];
  for (const d of clone(t.days)) {
    if (d.dayIndex > dayIndex) out.push({ ...d, dayIndex: d.dayIndex + 1 });
    else out.push(d);
    if (d.dayIndex === dayIndex)
      out.push({ ...clone(d), dayIndex: dayIndex + 1, name: `${d.name} copy` });
  }
  return { ...t, days: reindex(out) };
}

export function moveDay(t: ProgramTree, dayIndex: number, dir: -1 | 1): ProgramTree {
  const other = dayIndex + dir;
  if (other < 0 || other >= dayCount(t)) return t;
  const days = clone(t.days).map((d) =>
    d.dayIndex === dayIndex
      ? { ...d, dayIndex: other }
      : d.dayIndex === other
        ? { ...d, dayIndex }
        : d,
  );
  return { ...t, days: reindex(days) };
}

export function renameDay(
  t: ProgramTree,
  week: number,
  day: number,
  name: string,
  allWeeks = false,
): ProgramTree {
  return {
    ...t,
    days: t.days.map((d) =>
      d.dayIndex === day && (allWeeks || d.weekIndex === week) ? { ...d, name } : d,
    ),
  };
}

export function setDayNotes(t: ProgramTree, week: number, day: number, notes: string): ProgramTree {
  return {
    ...t,
    days: t.days.map((d) =>
      d.weekIndex === week && d.dayIndex === day ? { ...d, notes: notes || undefined } : d,
    ),
  };
}

// ---- weeks ----

/** Appends a week as a copy of the last one. */
export function addWeek(t: ProgramTree): ProgramTree {
  const last = weekCount(t) - 1;
  const copies = clone(t.days)
    .filter((d) => d.weekIndex === last)
    .map((d) => ({ ...d, weekIndex: last + 1 }));
  return { ...t, days: reindex([...t.days, ...copies]) };
}

export function removeLastWeek(t: ProgramTree): ProgramTree {
  const last = weekCount(t) - 1;
  if (last <= 0) return t;
  const phases = t.phases
    ?.map((p) => ({ ...p, endWeek: Math.min(p.endWeek, last - 1) }))
    .filter((p) => p.startWeek <= p.endWeek);
  return { ...t, days: t.days.filter((d) => d.weekIndex !== last), phases };
}

/** Replaces the target weeks with copies of the source week. */
export function copyWeek(t: ProgramTree, from: number, to: number[]): ProgramTree {
  const source = clone(t.days).filter((d) => d.weekIndex === from);
  const targets = new Set(to.filter((w) => w !== from));
  const kept = t.days.filter((d) => !targets.has(d.weekIndex));
  const copies = [...targets].flatMap((w) => source.map((d) => ({ ...clone(d), weekIndex: w })));
  return { ...t, days: reindex([...kept, ...copies]) };
}

// ---- exercises ----

function mapDay(
  t: ProgramTree,
  week: number,
  day: number,
  f: (d: TreeDay) => TreeDay,
): ProgramTree {
  return {
    ...t,
    days: t.days.map((d) => (d.weekIndex === week && d.dayIndex === day ? f(clone(d)) : d)),
  };
}

/** Superset groups must be numbered 1..n and every group needs two or more neighbours. */
export function normalizeSupersets(exercises: TreeExercise[]): TreeExercise[] {
  const counts = new Map<number, number>();
  for (const e of exercises)
    if (e.supersetGroup !== null)
      counts.set(e.supersetGroup, (counts.get(e.supersetGroup) ?? 0) + 1);
  const remap = new Map<number, number>();
  return exercises.map((e) => {
    let g = e.supersetGroup;
    if (g !== null && (counts.get(g) ?? 0) < 2) g = null;
    if (g !== null) {
      if (!remap.has(g)) remap.set(g, remap.size + 1);
      g = remap.get(g) as number;
    }
    return { ...e, supersetGroup: g };
  });
}

export function addExercise(
  t: ProgramTree,
  week: number,
  day: number,
  key: string,
  allWeeks = false,
): ProgramTree {
  const apply = (d: TreeDay) => ({ ...d, exercises: [...d.exercises, newExercise(key)] });
  if (!allWeeks) return mapDay(t, week, day, apply);
  return { ...t, days: t.days.map((d) => (d.dayIndex === day ? apply(clone(d)) : d)) };
}

export function removeExercise(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  allWeeks = false,
): ProgramTree {
  const apply = (d: TreeDay) => ({
    ...d,
    exercises: normalizeSupersets(d.exercises.filter((_, i) => i !== index)),
  });
  if (!allWeeks) return mapDay(t, week, day, apply);
  return { ...t, days: t.days.map((d) => (d.dayIndex === day ? apply(clone(d)) : d)) };
}

export function moveExercise(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  dir: -1 | 1,
): ProgramTree {
  return mapDay(t, week, day, (d) => {
    const j = index + dir;
    if (j < 0 || j >= d.exercises.length) return d;
    const list = [...d.exercises];
    [list[index], list[j]] = [list[j], list[index]];
    return { ...d, exercises: normalizeSupersets(list) };
  });
}

export function updateExercise(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  patch: Partial<TreeExercise>,
): ProgramTree {
  return mapDay(t, week, day, (d) => ({
    ...d,
    exercises: d.exercises.map((e, i) => (i === index ? { ...e, ...patch } : e)),
  }));
}

/** Pairs an exercise with the next one, or takes it out of its superset. */
export function toggleSuperset(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
): ProgramTree {
  return mapDay(t, week, day, (d) => {
    const list = [...d.exercises];
    const me = list[index];
    if (!me) return d;
    if (me.supersetGroup !== null) list[index] = { ...me, supersetGroup: null };
    else if (list[index + 1]) {
      const group =
        list[index + 1].supersetGroup ?? Math.max(0, ...list.map((e) => e.supersetGroup ?? 0)) + 1;
      list[index] = { ...me, supersetGroup: group };
      list[index + 1] = { ...list[index + 1], supersetGroup: group };
    }
    return { ...d, exercises: normalizeSupersets(list) };
  });
}

export function replaceExerciseSets(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  sets: TreeSet[],
): ProgramTree {
  return updateExercise(t, week, day, index, { sets });
}

/** Copies one exercise (sets, rule, notes) to the same position in the other weeks. */
export function copyExerciseToWeeks(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  weeks: number[],
): ProgramTree {
  const src = findDay(t, week, day)?.exercises[index];
  if (!src) return t;
  return {
    ...t,
    days: t.days.map((d) => {
      if (d.dayIndex !== day || d.weekIndex === week || !weeks.includes(d.weekIndex)) return d;
      const list = [...d.exercises];
      if (list[index] && list[index].exercise === src.exercise) list[index] = clone(src);
      return { ...d, exercises: list };
    }),
  };
}

/**
 * Sets the same sets, reps, load and RPE for every working set of one exercise in one week.
 * Used by the week-by-week table.
 */
export function setWeekPrescription(
  t: ProgramTree,
  week: number,
  day: number,
  index: number,
  p: {
    sets: number;
    repsMin: number;
    repsMax: number;
    loadType: TreeSet['loadType'];
    loadValue: number | null;
    rpeTarget: number | null;
  },
): ProgramTree {
  return mapDay(t, week, day, (d) => ({
    ...d,
    exercises: d.exercises.map((e, i) => {
      if (i !== index) return e;
      const warm = e.sets.filter((s) => s.setType === 'warmup');
      const working = e.sets.filter((s) => s.setType !== 'warmup');
      const proto = working[0] ?? defaultSet();
      const sets = Array.from({ length: Math.max(1, p.sets) }, (_, k) => ({
        ...(working[k] ?? proto),
        repsMin: p.repsMin,
        repsMax: Math.max(p.repsMin, p.repsMax),
        loadType: p.loadType,
        loadValue: p.loadType === 'absolute' || p.loadType === 'pct1rm' ? p.loadValue : null,
        rpeTarget: p.rpeTarget,
      }));
      return { ...e, sets: [...warm, ...sets] };
    }),
  }));
}

// ---- phases ----

export function setPhases(t: ProgramTree, phases: NonNullable<ProgramTree['phases']>): ProgramTree {
  return { ...t, phases: phases.length ? phases : undefined };
}

/** Plain-language problems that would stop a save, beyond the schema validation. */
export function phaseProblems(t: ProgramTree): string[] {
  const weeks = weekCount(t);
  const out: string[] = [];
  for (const p of t.phases ?? []) {
    if (!p.name.trim()) out.push('Every phase needs a name');
    if (p.startWeek < 0 || p.endWeek >= weeks || p.startWeek > p.endWeek)
      out.push(`Phase "${p.name || 'unnamed'}" must stay inside weeks 1 to ${weeks}`);
  }
  return out;
}
