import {
  EQUIPMENT,
  EQUIPMENT_TAGS,
  GOALS,
  LEVELS,
  LOAD_TYPES,
  MUSCLES,
  PATTERNS,
  PROGRESSION_TYPES,
  SET_TYPES,
  STRENGTH_LIFTS,
} from '../config/vocab';
import { PROGRAM_SCHEMA_VERSION } from './programTree';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const inList = (list: readonly string[], v: unknown): boolean =>
  typeof v === 'string' && list.includes(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Returns a list of problems; empty means valid. Never throws. */
export function validateExercise(e: unknown): string[] {
  if (!isObj(e)) return ['exercise is not an object'];
  const id = isStr(e.seedKey) ? e.seedKey : '?';
  const errs: string[] = [];
  const bad = (m: string) => errs.push(`${id}: ${m}`);
  if (!isStr(e.seedKey) || !/^[a-z0-9-]+$/.test(e.seedKey))
    bad('seedKey must be lowercase letters, digits and dashes');
  if (!isStr(e.name) || !e.name.trim()) bad('name is required');
  for (const field of ['primaryMuscles', 'secondaryMuscles'] as const) {
    const list = e[field];
    if (!Array.isArray(list)) bad(`${field} must be a list`);
    else
      for (const m of list) if (!inList(MUSCLES, m)) bad(`unknown muscle ${String(m)} in ${field}`);
  }
  if (Array.isArray(e.primaryMuscles) && e.primaryMuscles.length === 0)
    bad('needs at least one primary muscle');
  if (!inList(EQUIPMENT, e.equipment)) bad(`unknown equipment ${String(e.equipment)}`);
  if (!inList(PATTERNS, e.movementPattern))
    bad(`unknown movement pattern ${String(e.movementPattern)}`);
  if (e.strengthLift !== null && !inList(STRENGTH_LIFTS, e.strengthLift)) bad('bad strengthLift');
  if (!isStr(e.instructions) || !e.instructions.trim()) bad('instructions are required');
  return errs;
}

export function validateSet(s: unknown, where: string): string[] {
  if (!isObj(s)) return [`${where}: set is not an object`];
  const errs: string[] = [];
  const bad = (m: string) => errs.push(`${where}: ${m}`);
  if (!inList(SET_TYPES, s.setType)) bad('bad setType');
  if (!isNum(s.repsMin) || !isNum(s.repsMax) || s.repsMin < 1 || s.repsMin > s.repsMax)
    bad('rep range must have 1 <= min <= max');
  if (!inList(LOAD_TYPES, s.loadType)) bad('bad loadType');
  if (s.loadType === 'pct1rm' && !(isNum(s.loadValue) && s.loadValue >= 1 && s.loadValue <= 120))
    bad('percent must be between 1 and 120');
  if (
    s.loadType === 'absolute' &&
    s.loadValue !== null &&
    !(isNum(s.loadValue) && s.loadValue >= 0)
  )
    bad('absolute load must be a number or null');
  if (s.rpeTarget !== null && !(isNum(s.rpeTarget) && s.rpeTarget >= 6 && s.rpeTarget <= 10))
    bad('rpeTarget must be 6 to 10 or null');
  if (s.restSec !== null && !(isNum(s.restSec) && s.restSec >= 0 && s.restSec <= 1800))
    bad('restSec must be 0 to 1800 or null');
  return errs;
}

/** Validates a program tree. When knownExercises is given, every exercise must resolve to it. */
export function validateProgramTree(t: unknown, knownExercises?: Set<string>): string[] {
  if (!isObj(t)) return ['program is not an object'];
  const errs: string[] = [];
  const bad = (m: string) => errs.push(m);
  if (t.schemaVersion !== PROGRAM_SCHEMA_VERSION)
    bad(`schemaVersion must be ${PROGRAM_SCHEMA_VERSION}`);
  if (!isStr(t.title) || !t.title.trim()) bad('title is required');
  if (!isStr(t.description)) bad('description must be text');
  if (!inList(GOALS, t.goal)) bad('bad goal');
  if (!inList(LEVELS, t.level)) bad('bad level');
  if (!Array.isArray(t.equipmentTags) || !t.equipmentTags.every((x) => inList(EQUIPMENT_TAGS, x)))
    bad('bad equipmentTags');
  if (!isNum(t.minutesPerWorkout) || t.minutesPerWorkout < 5 || t.minutesPerWorkout > 240)
    bad('minutesPerWorkout must be 5 to 240');
  if (!Array.isArray(t.days) || t.days.length === 0)
    return [...errs, 'a program needs at least one day'];

  const seen = new Set<string>();
  const perWeek = new Map<number, number>();
  t.days.forEach((d: unknown, i) => {
    const where = `day ${i + 1}`;
    if (!isObj(d)) return bad(`${where}: not an object`);
    if (!isNum(d.weekIndex) || !Number.isInteger(d.weekIndex) || d.weekIndex < 0)
      bad(`${where}: bad weekIndex`);
    if (!isNum(d.dayIndex) || !Number.isInteger(d.dayIndex) || d.dayIndex < 0)
      bad(`${where}: bad dayIndex`);
    if (!isStr(d.name) || !d.name.trim()) bad(`${where}: name is required`);
    const key = `${String(d.weekIndex)}:${String(d.dayIndex)}`;
    if (seen.has(key)) bad(`${where}: duplicate week/day ${key}`);
    seen.add(key);
    if (isNum(d.weekIndex)) perWeek.set(d.weekIndex, (perWeek.get(d.weekIndex) ?? 0) + 1);
    if (!Array.isArray(d.exercises) || d.exercises.length === 0)
      return bad(`${where}: needs at least one exercise`);
    d.exercises.forEach((ex: unknown, j) => {
      const w = `${where}, exercise ${j + 1}`;
      if (!isObj(ex)) return bad(`${w}: not an object`);
      if (!isStr(ex.exercise) || !ex.exercise.trim()) bad(`${w}: exercise is required`);
      else if (knownExercises && !knownExercises.has(ex.exercise))
        bad(`${w}: unknown exercise ${ex.exercise}`);
      if (ex.supersetGroup !== null && !isNum(ex.supersetGroup)) bad(`${w}: bad supersetGroup`);
      if (!isStr(ex.notes)) bad(`${w}: notes must be text`);
      if (ex.alternatives !== undefined) {
        if (!Array.isArray(ex.alternatives) || !ex.alternatives.every((a) => isStr(a) && a.trim()))
          bad(`${w}: alternatives must be a list of exercise names`);
        else if (knownExercises)
          for (const a of ex.alternatives as string[])
            if (!knownExercises.has(a)) bad(`${w}: unknown alternative ${a}`);
      }
      const rule = ex.progressionRule;
      if (!isObj(rule) || !inList(PROGRESSION_TYPES, rule.type)) bad(`${w}: bad progressionRule`);
      if (!Array.isArray(ex.sets) || ex.sets.length === 0)
        return bad(`${w}: needs at least one set`);
      ex.sets.forEach((s: unknown, k) => errs.push(...validateSet(s, `${w}, set ${k + 1}`)));
    });
  });
  const counts = new Set(perWeek.values());
  if (counts.size > 1) bad('every week must have the same number of days');
  const weeks = [...perWeek.keys()].sort((a, b) => a - b);
  if (weeks.some((w, i) => w !== i)) bad('weeks must be numbered from 0 without gaps');
  return errs;
}

export function validateStandards(s: unknown): string[] {
  if (!isObj(s) || !isObj(s.lifts)) return ['standards need a lifts object'];
  const errs: string[] = [];
  if (!isStr(s.notes) || !/approximate/i.test(s.notes))
    errs.push('standards notes must say the values are approximate');
  for (const lift of STRENGTH_LIFTS) {
    const row = (s.lifts as Obj)[lift];
    if (!Array.isArray(row) || row.length !== 5 || !row.every(isNum))
      errs.push(`${lift}: needs five numbers`);
    else if (row.some((v, i) => i > 0 && v <= (row[i - 1] as number)))
      errs.push(`${lift}: thresholds must increase`);
  }
  return errs;
}
