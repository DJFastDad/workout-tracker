import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import {
  deleteProgram,
  duplicateProgram,
  exportProgramTree,
  getProgramDetail,
  importProgram,
  listProgramItems,
  parseProgramImport,
  startProgram,
  trainingMaxNeeds,
} from '../data/programs';
import { insertProgramTree } from '../data/repo';
import { stamp } from '../data/ids';

const titleId = async (title: string) =>
  (await db.programs
    .where('title')
    .equals(title)
    .filter((p) => !p.runCopyOf)
    .first())!.id;

beforeEach(async () => {
  useTestDb(`prog-${Math.random()}`);
  await loadSeed(seedBundle);
});

describe('program data', () => {
  it('lists seed programs with stats', async () => {
    const items = await listProgramItems();
    expect(items.length).toBe(10);
    expect(items.every((i) => i.timesRun === 0 && i.lastUsedAt === null)).toBe(true);
    const ul = items.find((i) => i.title === 'Upper Lower Strength');
    expect(ul).toMatchObject({ daysPerWeek: 4, weeks: 12, goal: 'strength' });
  });

  it('builds an overview from the exercises', async () => {
    const d = await getProgramDetail(await titleId('Powerbuilding'));
    expect(d?.days.length).toBe(50);
    expect(d?.muscles).toContain('quads');
    expect(d?.muscles).toContain('chest');
  });

  it('computes training max needs and prefers history', async () => {
    const id = await titleId('Upper Lower Strength');
    const needs = await trainingMaxNeeds(id);
    expect(needs.map((n) => n.exercise.seedKey).sort()).toEqual([
      'back-squat',
      'barbell-bench-press',
      'barbell-row',
      'conventional-deadlift',
      'standing-overhead-press',
    ]);
    expect(needs.every((n) => n.suggestedKg === null)).toBe(true);
    const squat = needs.find((n) => n.exercise.seedKey === 'back-squat')!;
    await db.personalRecords.add({
      ...stamp({}),
      exerciseId: squat.exercise.id,
      recordType: 'e1rm',
      repCount: 0,
      valueKg: 200,
      loggedSetId: 'x',
      achievedAt: new Date().toISOString(),
    });
    const again = await trainingMaxNeeds(id);
    expect(again.find((n) => n.exercise.seedKey === 'back-squat')?.suggestedKg).toBeCloseTo(180, 6);
  });

  it('a program with no percent sets needs no training maxes', async () => {
    expect(await trainingMaxNeeds(await titleId('Home Dumbbell Full Body'))).toEqual([]);
  });

  it('starts a program and records runs for sorting', async () => {
    const id = await titleId('Full Body Linear (Beginner)');
    const upId = await startProgram(id, {});
    const up = await db.userPrograms.get(upId);
    expect(up).toMatchObject({
      status: 'active',
      currentWeek: 0,
      currentDay: 0,
      autoProgression: true,
    });
    expect(up?.programId).not.toBe(id);
    expect((await db.programs.get(up!.programId))?.runCopyOf).toBe(id);
    // The copy is hidden from the library but holds the full plan.
    expect((await listProgramItems()).some((i) => i.id === up!.programId)).toBe(false);
    expect(await db.programDays.where('programId').equals(up!.programId).count()).toBe(24);
    const item = (await listProgramItems()).find((i) => i.id === id)!;
    expect(item.lastUsedAt).not.toBeNull();
    expect(item.timesRun).toBe(1);
    // Starting again pauses the first run.
    const second = await startProgram(id, {});
    expect((await db.userPrograms.get(upId))?.status).toBe('paused');
    expect((await db.userPrograms.get(second))?.status).toBe('active');
    expect((await listProgramItems()).find((i) => i.id === id)?.timesRun).toBe(2);
  });

  it('exports and imports a program with the same content', async () => {
    const id = await titleId('Upper Lower Strength');
    const tree = (await exportProgramTree(id))!;
    expect(tree.schemaVersion).toBe(1);
    const parsed = await parseProgramImport(JSON.stringify(tree));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.newExercises).toEqual([]);
    const newId = await importProgram(parsed.tree);
    expect(newId).not.toBe(id);
    const again = (await exportProgramTree(newId))!;
    expect(again).toEqual(tree);
    expect((await db.programs.get(newId))?.origin).toBe('imported');
    // New ids everywhere.
    const oldDays = new Set(
      (await db.programDays.where('programId').equals(id).toArray()).map((d) => d.id),
    );
    const newDays = await db.programDays.where('programId').equals(newId).toArray();
    expect(newDays.some((d) => oldDays.has(d.id))).toBe(false);
  });

  it('carries custom exercises through export and import', async () => {
    const custom = {
      ...stamp({}),
      name: 'Zercher Good Morning',
      primaryMuscles: ['lower_back'],
      secondaryMuscles: ['glutes'],
      equipment: 'barbell',
      movementPattern: 'hinge',
      strengthLift: null,
      instructions: '',
      isCustom: true,
      archived: false,
    };
    await db.exercises.add(custom);
    const tree = {
      schemaVersion: 1,
      title: 'Mine',
      description: 'd',
      goal: 'strength',
      level: 'beginner',
      equipmentTags: [],
      minutesPerWorkout: 30,
      days: [
        {
          weekIndex: 0,
          dayIndex: 0,
          name: 'A',
          exercises: [
            {
              exercise: 'Zercher Good Morning',
              supersetGroup: null,
              notes: '',
              progressionRule: { type: 'none' },
              sets: [
                {
                  setType: 'working',
                  repsMin: 5,
                  repsMax: 5,
                  loadType: 'rpe',
                  loadValue: null,
                  rpeTarget: 8,
                  restSec: 90,
                },
              ],
            },
          ],
        },
      ],
    };
    const id = await insertProgramTree(tree as never, 'user');
    const exported = (await exportProgramTree(id))!;
    expect(exported.customExercises?.[0]).toMatchObject({
      name: 'Zercher Good Morning',
      primaryMuscles: ['lower_back'],
      equipment: 'barbell',
    });
    // Import on a fresh database recreates the exercise with its muscles.
    useTestDb(`fresh-${Math.random()}`);
    const parsed = await parseProgramImport(JSON.stringify(exported));
    expect(parsed.ok && parsed.newExercises).toEqual(['Zercher Good Morning']);
    if (!parsed.ok) return;
    await importProgram(parsed.tree);
    const ex = await db.exercises.where('name').equals('Zercher Good Morning').first();
    expect(ex).toMatchObject({
      isCustom: true,
      primaryMuscles: ['lower_back'],
      movementPattern: 'hinge',
    });
  });

  it('rejects malformed imports and changes nothing', async () => {
    const before = await db.programs.count();
    const bad1 = await parseProgramImport('not json');
    expect(bad1).toEqual({ ok: false, error: 'This file is not valid JSON.' });
    const bad2 = await parseProgramImport(JSON.stringify({ schemaVersion: 1, title: 'x' }));
    expect(bad2.ok).toBe(false);
    const bad3 = await parseProgramImport(
      JSON.stringify({
        ...(await exportProgramTree(await titleId('Powerbuilding')))!,
        schemaVersion: 99,
      }),
    );
    expect(bad3.ok === false && bad3.error).toContain('schemaVersion');
    const bad4 = await parseProgramImport('[]');
    expect(bad4.ok).toBe(false);
    expect(await db.programs.count()).toBe(before);
  });

  it('duplicates into Mine with a copy title', async () => {
    const id = await titleId('Powerbuilding');
    const copy = (await duplicateProgram(id))!;
    const p = await db.programs.get(copy);
    expect(p).toMatchObject({ title: 'Copy of Powerbuilding', origin: 'user' });
    expect(await db.programDays.where('programId').equals(copy).count()).toBe(50);
  });

  it('soft-deletes seed and used programs, hard-deletes unused user programs', async () => {
    const seedId = await titleId('Powerbuilding');
    expect(await deleteProgram(seedId)).toBe('soft');
    expect((await listProgramItems()).some((i) => i.id === seedId)).toBe(false);
    expect(await db.programs.get(seedId)).toBeDefined();
    expect(await getProgramDetail(seedId)).toBeNull();

    const copy = (await duplicateProgram(await titleId('Bodyweight And Bands')))!;
    const days = await db.programDays.where('programId').equals(copy).count();
    expect(days).toBeGreaterThan(0);
    expect(await deleteProgram(copy)).toBe('hard');
    expect(await db.programs.get(copy)).toBeUndefined();
    expect(await db.programDays.where('programId').equals(copy).count()).toBe(0);

    const copy2 = (await duplicateProgram(await titleId('Bodyweight And Bands')))!;
    await startProgram(copy2, {});
    expect(await deleteProgram(copy2)).toBe('soft');
    expect(
      (
        await db.userPrograms
          .where('programId')
          .anyOf([
            copy2,
            ...(await db.programs.filter((p) => p.runCopyOf === copy2).toArray()).map((p) => p.id),
          ])
          .first()
      )?.status,
    ).toBe('paused');
  });

  it('does not bring a deleted seed program back on a seed update', async () => {
    const id = await titleId('Powerbuilding');
    await deleteProgram(id);
    await loadSeed({ ...seedBundle, version: seedBundle.version + 1 });
    expect(await db.programs.where('title').equals('Powerbuilding').count()).toBe(1);
  });
});

describe('builder saves', () => {
  it('creates a user program, edits it in place keeping favorite and rating, and round-trips', async () => {
    const { addExercise, addWeek, emptyTree, setWeekPrescription } =
      await import('../domain/builder');
    const { saveBuiltProgram, setFavorite, setRating } = await import('../data/programs');
    let t = emptyTree();
    t.title = 'My Plan';
    t = addExercise(t, 0, 0, 'back-squat');
    t = addWeek(t);
    t = setWeekPrescription(t, 1, 0, 0, {
      sets: 5,
      repsMin: 3,
      repsMax: 3,
      loadType: 'pct1rm',
      loadValue: 85,
      rpeTarget: null,
    });
    const id = await saveBuiltProgram(null, t);
    const row = (await db.programs.get(id))!;
    expect([row.origin, row.weeks, row.daysPerWeek]).toEqual(['user', 2, 1]);
    const d = (await getProgramDetail(id))!;
    expect(d.days[1].exercises[0].sets.length).toBe(5);
    expect(d.days[1].exercises[0].sets[0]).toMatchObject({ loadType: 'pct1rm', loadValue: 85 });

    await setFavorite(id, true);
    await setRating(id, 4);
    t = addExercise(t, 0, 0, 'barbell-row', true);
    t.title = 'My Plan v2';
    await saveBuiltProgram(id, t);
    const after = (await db.programs.get(id))!;
    expect([after.title, after.favorite, after.userRating, after.id]).toEqual([
      'My Plan v2',
      true,
      4,
      id,
    ]);
    expect(await db.programDays.where('programId').equals(id).count()).toBe(2);
    expect((await exportProgramTree(id))!.days.map((x) => x.exercises.length)).toEqual([2, 2]);
    // no orphans from the first save
    const dayIds = (await db.programDays.where('programId').equals(id).toArray()).map((x) => x.id);
    const pes = await db.programExercises.toArray();
    expect(pes.filter((p) => dayIds.includes(p.programDayId)).length).toBe(4);
    expect(await db.programSets.count()).toBeGreaterThan(0);
    const setOwners = new Set((await db.programSets.toArray()).map((s) => s.programExerciseId));
    const peIds = new Set(pes.map((p) => p.id));
    expect([...setOwners].every((o) => peIds.has(o))).toBe(true);
  });

  it('rejects an invalid program and saves nothing', async () => {
    const { emptyTree } = await import('../domain/builder');
    const { saveBuiltProgram } = await import('../data/programs');
    const before = await db.programs.count();
    await expect(saveBuiltProgram(null, emptyTree())).rejects.toThrow();
    expect(await db.programs.count()).toBe(before);
  });
});
