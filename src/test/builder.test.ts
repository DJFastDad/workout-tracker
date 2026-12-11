import { describe, expect, it } from 'vitest';
import {
  addDay,
  addExercise,
  addWeek,
  copyExerciseToWeeks,
  copyWeek,
  dayCount,
  duplicateDay,
  emptyTree,
  findDay,
  moveDay,
  moveExercise,
  normalizeSupersets,
  phaseProblems,
  removeDay,
  removeExercise,
  removeLastWeek,
  setPhases,
  setWeekPrescription,
  toggleSuperset,
  weekCount,
  renameDay,
  replaceExerciseSets,
  defaultSet,
  newExercise,
} from '../domain/builder';
import { validateProgramTree } from '../data/validate';
import type { ProgramTree } from '../data/programTree';

function base(): ProgramTree {
  let t = emptyTree();
  t.title = 'Test';
  t = addExercise(t, 0, 0, 'back-squat');
  t = addExercise(t, 0, 0, 'barbell-row');
  return t;
}

describe('builder structure', () => {
  it('starts as a one-day, one-week program', () => {
    const t = emptyTree();
    expect([weekCount(t), dayCount(t)]).toEqual([1, 1]);
  });

  it('keeps weeks aligned when days and weeks change', () => {
    let t = addWeek(addWeek(base()));
    expect(weekCount(t)).toBe(3);
    t = addDay(t);
    expect(t.days.filter((d) => d.dayIndex === 1).length).toBe(3);
    expect(findDay(t, 2, 0)?.exercises.length).toBe(2); // new weeks copy the last week
    expect(findDay(t, 2, 1)?.exercises.length).toBe(0);
    t = removeDay(t, 1);
    expect(dayCount(t)).toBe(1);
    expect(removeDay(t, 0)).toBe(t); // the last day cannot be removed
    t = removeLastWeek(t);
    expect(weekCount(t)).toBe(2);
    expect(removeLastWeek(removeLastWeek(t))).toEqual(removeLastWeek(t));
  });

  it('duplicates a day in every week, shifting later days', () => {
    let t = addWeek(base());
    t = addDay(t, 'Day 2');
    t = duplicateDay(t, 0);
    expect(dayCount(t)).toBe(3);
    expect(findDay(t, 1, 1)?.name).toBe('Day 1 copy');
    expect(findDay(t, 1, 1)?.exercises.map((e) => e.exercise)).toEqual([
      'back-squat',
      'barbell-row',
    ]);
    expect(findDay(t, 1, 2)?.name).toBe('Day 2');
  });

  it('reorders days across all weeks', () => {
    let t = addWeek(addDay(base(), 'Pull'));
    t = moveDay(t, 1, -1);
    expect([0, 1].map((w) => findDay(t, w, 0)?.name)).toEqual(['Pull', 'Pull']);
    expect(moveDay(t, 0, -1)).toBe(t);
    t = renameDay(t, 0, 1, 'Push', true);
    expect([0, 1].map((w) => findDay(t, w, 1)?.name)).toEqual(['Push', 'Push']);
  });

  it('copies a week over others and does not change the source', () => {
    let t = addWeek(addWeek(base()));
    t = removeExercise(t, 0, 0, 1);
    const copied = copyWeek(t, 0, [1, 2, 0]);
    expect(copied.days.length).toBe(3);
    expect(copied.days.every((d) => d.exercises.length === 1)).toBe(true);
    expect(t.days.find((d) => d.weekIndex === 1)?.exercises.length).toBe(2); // original untouched
  });
});

describe('builder exercises', () => {
  it('adds to one week or all weeks, removes and moves', () => {
    let t = addWeek(base());
    t = addExercise(t, 0, 0, 'plank', true);
    expect(findDay(t, 1, 0)?.exercises.length).toBe(3);
    t = removeExercise(t, 1, 0, 2);
    expect(findDay(t, 1, 0)?.exercises.length).toBe(2);
    expect(findDay(t, 0, 0)?.exercises.length).toBe(3);
    t = moveExercise(t, 0, 0, 0, 1);
    expect(findDay(t, 0, 0)?.exercises[0].exercise).toBe('barbell-row');
    expect(moveExercise(t, 0, 0, 0, -1)).toEqual(t);
  });

  it('pairs and unpairs supersets and drops lonely groups', () => {
    let t = base();
    t = toggleSuperset(t, 0, 0, 0);
    expect(findDay(t, 0, 0)?.exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);
    t = removeExercise(t, 0, 0, 1);
    expect(findDay(t, 0, 0)?.exercises[0].supersetGroup).toBeNull();
    t = toggleSuperset(base(), 0, 0, 1); // last exercise has no partner
    expect(findDay(t, 0, 0)?.exercises.map((e) => e.supersetGroup)).toEqual([null, null]);
    expect(
      normalizeSupersets([
        { ...newExercise('a'), supersetGroup: 7 },
        { ...newExercise('b'), supersetGroup: 7 },
        { ...newExercise('c'), supersetGroup: 9 },
      ]).map((e) => e.supersetGroup),
    ).toEqual([1, 1, null]);
  });

  it('copies one exercise to other weeks only where the exercise matches', () => {
    let t = addWeek(addWeek(base()));
    t = setWeekPrescription(t, 0, 0, 0, {
      sets: 5,
      repsMin: 5,
      repsMax: 5,
      loadType: 'pct1rm',
      loadValue: 80,
      rpeTarget: null,
    });
    const c = copyExerciseToWeeks(t, 0, 0, 0, [1]);
    expect(findDay(c, 1, 0)?.exercises[0].sets.length).toBe(5);
    expect(findDay(c, 2, 0)?.exercises[0].sets.length).toBe(3);
  });

  it('week-by-week prescriptions differ between weeks and keep warm-ups', () => {
    let t = addWeek(base());
    t = setWeekPrescription(t, 1, 0, 0, {
      sets: 4,
      repsMin: 3,
      repsMax: 5,
      loadType: 'pct1rm',
      loadValue: 85,
      rpeTarget: null,
    });
    const w0 = findDay(t, 0, 0)!.exercises[0].sets;
    const w1 = findDay(t, 1, 0)!.exercises[0].sets;
    expect(w0.length).toBe(3);
    expect(w1.length).toBe(4);
    expect(w1[0]).toMatchObject({ repsMin: 3, repsMax: 5, loadType: 'pct1rm', loadValue: 85 });
    expect(w0[0].loadType).toBe('absolute');
    // swapping to RPE clears the load value
    t = setWeekPrescription(t, 1, 0, 0, {
      sets: 4,
      repsMin: 3,
      repsMax: 5,
      loadType: 'rpe',
      loadValue: 90,
      rpeTarget: 8,
    });
    expect(findDay(t, 1, 0)!.exercises[0].sets[0]).toMatchObject({
      loadType: 'rpe',
      loadValue: null,
      rpeTarget: 8,
    });
    // max reps never below min
    t = setWeekPrescription(t, 1, 0, 0, {
      sets: 1,
      repsMin: 10,
      repsMax: 4,
      loadType: 'absolute',
      loadValue: 50,
      rpeTarget: null,
    });
    expect(findDay(t, 1, 0)!.exercises[0].sets[0].repsMax).toBe(10);
  });
});

describe('phases and validation', () => {
  it('flags phases outside the program', () => {
    let t = addWeek(base());
    t = setPhases(t, [{ name: 'Build', startWeek: 0, endWeek: 3 }]);
    expect(phaseProblems(t)).toHaveLength(1);
    t = setPhases(t, [{ name: 'Build', startWeek: 0, endWeek: 1 }]);
    expect(phaseProblems(t)).toEqual([]);
    expect(setPhases(t, []).phases).toBeUndefined();
    // shrinking the program trims a phase
    const shrunk = removeLastWeek(t);
    expect(shrunk.phases).toEqual([{ name: 'Build', startWeek: 0, endWeek: 0 }]);
  });

  it('builder output passes the schema check once it has a title and exercises', () => {
    const t = addWeek(base());
    expect(validateProgramTree(t)).toEqual([]);
    expect(validateProgramTree(emptyTree()).length).toBeGreaterThan(0); // no title, empty day
  });

  it('does not change its input', () => {
    const t = base();
    const snapshot = JSON.stringify(t);
    addWeek(t);
    addDay(t);
    duplicateDay(t, 0);
    toggleSuperset(t, 0, 0, 0);
    removeExercise(t, 0, 0, 0);
    expect(JSON.stringify(t)).toBe(snapshot);
  });
});

describe('builder edge cases', () => {
  it('adds and removes an exercise in every week, and ignores out-of-range moves', () => {
    let t = addWeek(base());
    t = addExercise(t, 0, 0, 'bench-press', true);
    expect(findDay(t, 0, 0)?.exercises.length).toBe(3);
    expect(findDay(t, 1, 0)?.exercises.length).toBe(3);
    t = removeExercise(t, 0, 0, 2, true);
    expect(findDay(t, 1, 0)?.exercises.length).toBe(2);
    expect(moveExercise(t, 0, 0, 0, -1)).toEqual(t);
    expect(moveExercise(t, 0, 0, 1, 1)).toEqual(t);
  });

  it('supersets: toggling the last or a missing exercise changes nothing, toggling twice undoes it', () => {
    const t = base();
    expect(toggleSuperset(t, 0, 0, 1)).toEqual(t);
    expect(toggleSuperset(t, 0, 0, 9)).toEqual(t);
    const linked = toggleSuperset(t, 0, 0, 0);
    expect(findDay(linked, 0, 0)?.exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);
    const undone = toggleSuperset(linked, 0, 0, 0);
    expect(findDay(undone, 0, 0)?.exercises.map((e) => e.supersetGroup)).toEqual([null, null]);
  });

  it('replaces the sets of one exercise', () => {
    const t = replaceExerciseSets(base(), 0, 0, 0, [defaultSet({ repsMin: 3, repsMax: 3 })]);
    expect(findDay(t, 0, 0)?.exercises[0].sets.length).toBe(1);
  });
});
