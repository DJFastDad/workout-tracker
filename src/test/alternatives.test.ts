import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import { exportProgramTree, getProgramDetail, importProgram, startProgram } from '../data/programs';
import { validateProgramTree } from '../data/validate';

const bbts = () =>
  db.programs
    .where('title')
    .equals('Bodybuilding Transformation System (Beginner)')
    .filter((p) => !p.runCopyOf)
    .first();

beforeEach(async () => {
  useTestDb(`alt-${Math.random()}`);
  await loadSeed(seedBundle);
});

describe('Bodybuilding Transformation System seed', () => {
  it('is 12 weeks of 5 days with two alternatives per exercise', async () => {
    const p = (await bbts())!;
    expect(p).toMatchObject({ weeks: 12, daysPerWeek: 5, level: 'beginner', goal: 'muscle' });
    const detail = (await getProgramDetail(p.id))!;
    expect(detail.days).toHaveLength(60);
    for (const d of detail.days)
      for (const e of d.exercises) {
        expect(e.alternatives).toHaveLength(2);
        expect(e.alternatives.map((a) => a.id)).not.toContain(e.exercise.id);
      }
  });

  it('uses one set in intro weeks and ends hard sets on failure in the ramping block', async () => {
    const detail = (await getProgramDetail((await bbts())!.id))!;
    const first = (w: number) =>
      detail.days.find((d) => d.day.weekIndex === w && d.day.dayIndex === 0)!;
    expect(first(0).exercises.every((e) => e.sets.length === 1)).toBe(true);
    expect(first(5).exercises.every((e) => e.sets.length === 1)).toBe(true);
    expect(first(2).exercises.every((e) => e.sets.length === 2)).toBe(true);
    const lateral = first(6).exercises.find((e) => e.exercise.name === 'High-Cable Lateral Raise')!;
    expect(lateral.sets.map((s) => s.setType)).toEqual(['working', 'failure']);
    expect(lateral.sets[1].rpeTarget).toBe(10);
  });

  it('keeps alternatives through export, import and a started run copy', async () => {
    const p = (await bbts())!;
    const tree = (await exportProgramTree(p.id))!;
    expect(validateProgramTree(tree)).toEqual([]);
    expect(tree.days[0].exercises[0].alternatives).toEqual([
      '45-incline-db-press',
      'incline-machine-press',
    ]);
    const newId = await importProgram(tree);
    const imported = (await getProgramDetail(newId))!;
    expect(imported.days[0].exercises[0].alternatives.map((a) => a.name)).toEqual([
      '45° Incline DB Press',
      '45° Incline Machine Press',
    ]);
    await startProgram(p.id, {});
    const copy = (await db.programs.filter((x) => x.runCopyOf === p.id).first())!;
    const copyDetail = (await getProgramDetail(copy.id))!;
    expect(copyDetail.days[0].exercises[0].alternatives).toHaveLength(2);
  });
});

describe('retired seed programs', () => {
  it('hides the old version and pauses its run, keeping history', async () => {
    const { retiredSeedPrograms } = await import('../config');
    const old = (await bbts())!;
    await db.programs.update(old.id, { seedKey: retiredSeedPrograms[0] });
    const runId = await startProgram(old.id, {});
    await db.settings.toCollection().modify({ seedVersion: 0 });
    await loadSeed(seedBundle);
    expect((await db.programs.get(old.id))?.deletedAt).toBeTruthy();
    expect((await db.userPrograms.get(runId))?.status).toBe('paused');
    expect(await bbts()).toBeTruthy();
  });
});
