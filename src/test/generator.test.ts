import { describe, expect, it } from 'vitest';
import {
  generateProgram,
  GeneratorError,
  type EquipmentProfile,
  type Experience,
  type GenExercise,
  type Goal,
} from '../domain/generator';

const EQUIP = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'smith',
  'ez_bar',
];
const ALLOWED: Record<EquipmentProfile, string[]> = {
  full_gym: EQUIP,
  garage_gym: ['barbell', 'dumbbell', 'bodyweight', 'kettlebell', 'band', 'ez_bar'],
  dumbbell_only: ['dumbbell', 'bodyweight'],
  home: ['dumbbell', 'bodyweight', 'band', 'kettlebell'],
};
const PATTERN_MUSCLES: Record<string, string[]> = {
  squat: ['quads', 'glutes'],
  hinge: ['hamstrings', 'glutes'],
  horizontal_press: ['chest'],
  vertical_press: ['front_delts'],
  horizontal_pull: ['upper_back', 'lats'],
  vertical_pull: ['lats'],
  lunge: ['quads', 'glutes'],
  core: ['abs'],
};
const ISO_UPPER = ['biceps', 'triceps', 'side_delts', 'rear_delts', 'chest', 'forearms'];
const ISO_LOWER = ['hamstrings', 'quads', 'calves'];

function pool(): GenExercise[] {
  const out: GenExercise[] = [];
  for (const eq of EQUIP) {
    for (const [pattern, primary] of Object.entries(PATTERN_MUSCLES)) {
      out.push({
        id: `${pattern}-${eq}`,
        name: `${pattern} ${eq}`,
        primary,
        secondary: [],
        equipment: eq,
        pattern,
        strengthLift: null,
      });
    }
    for (const m of ISO_UPPER)
      out.push({
        id: `iu-${m}-${eq}`,
        name: `${m} ${eq}`,
        primary: [m],
        secondary: [],
        equipment: eq,
        pattern: 'isolation_upper',
        strengthLift: null,
      });
    for (const m of ISO_LOWER)
      out.push({
        id: `il-${m}-${eq}`,
        name: `${m} ${eq}`,
        primary: [m],
        secondary: [],
        equipment: eq,
        pattern: 'isolation_lower',
        strengthLift: null,
      });
  }
  return out;
}
const ALL = pool();
const byId = new Map(ALL.map((e) => [e.id, e]));

const goals: Goal[] = ['strength', 'muscle', 'general'];
const experiences: Experience[] = ['beginner', 'intermediate', 'advanced'];
const equipments: EquipmentProfile[] = ['full_gym', 'garage_gym', 'dumbbell_only', 'home'];
const days = [2, 3, 4, 5, 6];
const minutes = [30, 45, 60, 90];

const combos = goals.flatMap((goal) =>
  experiences.flatMap((experience) =>
    equipments.flatMap((equipment) =>
      days.flatMap((d) =>
        minutes.map((m) => ({ goal, experience, equipment, daysPerWeek: d, sessionMinutes: m })),
      ),
    ),
  ),
);

describe('generator (every input combination)', () => {
  it('passes validation for all combinations', () => {
    expect(combos.length).toBe(720);
    for (const c of combos) {
      const label = JSON.stringify(c);
      const { tree } = generateProgram({ ...c, excludedIds: [] }, ALL);
      const dayKeys = new Set(tree.days.map((d) => `${d.weekIndex}:${d.dayIndex}`));
      expect(dayKeys.size, label).toBe(8 * c.daysPerWeek);
      expect(Math.max(...tree.days.map((d) => d.dayIndex)) + 1, label).toBe(c.daysPerWeek);
      expect(tree.minutesPerWorkout, label).toBeLessThanOrEqual(c.sessionMinutes * 1.1 + 1);
      for (const day of tree.days) {
        expect(day.exercises.length, label).toBeGreaterThanOrEqual(2);
        const ids = day.exercises.map((e) => e.exercise);
        expect(new Set(ids).size, label).toBe(ids.length);
        for (const ex of day.exercises) {
          const def = byId.get(ex.exercise);
          expect(def, label).toBeDefined();
          expect(ALLOWED[c.equipment], label).toContain(def?.equipment);
          expect(ex.sets.length, label).toBeGreaterThanOrEqual(1);
          for (const s of ex.sets) {
            expect(s.repsMin, label).toBeLessThanOrEqual(s.repsMax);
            expect(s.repsMin, label).toBeGreaterThanOrEqual(1);
            if (s.loadType === 'pct1rm') {
              expect(s.loadValue, label).toBeGreaterThanOrEqual(60);
              expect(s.loadValue, label).toBeLessThanOrEqual(100);
            }
            if (s.rpeTarget !== null) {
              expect(s.rpeTarget, label).toBeGreaterThanOrEqual(6);
              expect(s.rpeTarget, label).toBeLessThanOrEqual(10);
            }
          }
        }
      }
    }
  }, 60000);
});

describe('generator behaviour', () => {
  const base = {
    goal: 'muscle' as Goal,
    daysPerWeek: 4,
    sessionMinutes: 60,
    equipment: 'full_gym' as EquipmentProfile,
    experience: 'intermediate' as Experience,
    excludedIds: [],
  };

  it('picks the split by days', () => {
    const names = (d: number) => [
      ...new Set(
        generateProgram({ ...base, daysPerWeek: d }, ALL)
          .tree.days.filter((x) => x.weekIndex === 0)
          .map((x) => x.name),
      ),
    ];
    expect(names(3)).toEqual(['Full Body A', 'Full Body B', 'Full Body C']);
    expect(names(4)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    expect(names(6)).toEqual(['Push', 'Pull', 'Legs']);
    expect(names(5)).toEqual(['Push', 'Pull', 'Legs', 'Upper A', 'Lower A']);
  });

  it('never uses excluded exercises', () => {
    const excluded = ALL.filter((e) => e.equipment === 'barbell').map((e) => e.id);
    const { tree } = generateProgram({ ...base, excludedIds: excluded }, ALL);
    for (const d of tree.days)
      for (const e of d.exercises) expect(excluded).not.toContain(e.exercise);
  });

  it('only uses dumbbells and bodyweight for dumbbell only', () => {
    const { tree } = generateProgram({ ...base, equipment: 'dumbbell_only' }, ALL);
    for (const d of tree.days)
      for (const e of d.exercises)
        expect(['dumbbell', 'bodyweight']).toContain(byId.get(e.exercise)?.equipment);
  });

  it('makes the last week a deload with about 60 percent of the sets and RPE 6', () => {
    const { tree } = generateProgram(base, ALL);
    const first = tree.days.find((d) => d.weekIndex === 0 && d.dayIndex === 0)!;
    const last = tree.days.find((d) => d.weekIndex === 7 && d.dayIndex === 0)!;
    const total = (d: typeof first) => d.exercises.reduce((n, e) => n + e.sets.length, 0);
    expect(total(last)).toBeLessThan(total(first));
    expect(total(last) / total(first)).toBeGreaterThan(0.45);
    expect(total(last) / total(first)).toBeLessThan(0.8);
    for (const e of last.exercises) for (const s of e.sets) expect(s.rpeTarget).toBe(6);
    expect(tree.phases?.map((p) => p.name)).toEqual(['Base', 'Build', 'Deload']);
  });

  it('uses RPE loads for beginners and percent loads for the main lift otherwise', () => {
    const beginner = generateProgram({ ...base, experience: 'beginner' }, ALL).tree;
    expect(
      beginner.days
        .flatMap((d) => d.exercises.flatMap((e) => e.sets))
        .every((s) => s.loadType === 'rpe'),
    ).toBe(true);
    const adv = generateProgram({ ...base, experience: 'advanced' }, ALL).tree;
    const first = adv.days.find((d) => d.weekIndex === 0 && d.dayIndex === 0)!;
    expect(first.exercises[0].sets[0].loadType).toBe('pct1rm');
    expect(first.exercises[1].sets[0].loadType).toBe('rpe');
  });

  it('raises the main lift percentage across the block', () => {
    const { tree } = generateProgram({ ...base, goal: 'strength' }, ALL);
    const pct = (w: number) =>
      tree.days.find((d) => d.weekIndex === w && d.dayIndex === 0)!.exercises[0].sets[0]
        .loadValue as number;
    expect(pct(5)).toBeGreaterThan(pct(0));
    expect(pct(7)).toBeLessThan(pct(6));
  });

  it('sets rep ranges that match the goal', () => {
    const reps = (goal: Goal) =>
      generateProgram({ ...base, goal, experience: 'beginner' }, ALL).tree.days[0].exercises[0]
        .sets[0];
    expect(reps('strength').repsMax).toBeLessThanOrEqual(5);
    expect(reps('muscle').repsMax).toBeGreaterThanOrEqual(8);
  });

  it('reaches the weekly set target when the session is long enough', () => {
    const r = generateProgram({ ...base, sessionMinutes: 90 }, ALL);
    expect(
      r.notes.filter((n) => n.includes('weekly sets')),
      r.notes.join('\n'),
    ).toEqual([]);
  });

  it('says what it relaxed when time is too short for the volume target', () => {
    const r = generateProgram(
      { ...base, daysPerWeek: 2, sessionMinutes: 30, experience: 'advanced' },
      ALL,
    );
    expect(r.notes.some((n) => n.includes('weekly sets'))).toBe(true);
  });

  it('fails clearly when nothing matches', () => {
    expect(() => generateProgram({ ...base, excludedIds: ALL.map((e) => e.id) }, ALL)).toThrow(
      GeneratorError,
    );
  });

  it('clamps days per week to 2 to 6 and says so', () => {
    const r = generateProgram({ ...base, daysPerWeek: 9 }, ALL);
    expect(r.notes[0]).toContain('Days per week changed');
    expect(Math.max(...r.tree.days.map((d) => d.dayIndex)) + 1).toBe(6);
  });

  it('is deterministic', () => {
    expect(generateProgram(base, ALL)).toEqual(generateProgram(base, ALL));
  });
});
