import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { seedBundle } from '../seed';
import { settingsRepo } from '../data/repo';
import {
  TABLE_NAMES,
  csvCell,
  eraseAll,
  exportAll,
  importBackup,
  parseBackup,
  setsToCsv,
} from '../data/backup';
import {
  addExercise,
  completeSet,
  finishWorkout,
  loadWorkout,
  startQuickWorkout,
  updateSet,
} from '../data/workouts';
import { saveBodyweight } from '../data/progress';
import { stamp } from '../data/ids';

beforeEach(async () => {
  useTestDb(`bk-${Math.random()}`);
  await loadSeed(seedBundle);
});

async function logSomething() {
  const bench = (await db.exercises.where('seedKey').equals('barbell-bench-press').first())!;
  const wid = await startQuickWorkout();
  await addExercise(wid, bench.id);
  const v = (await loadWorkout(wid))!;
  for (const [i, w] of [60, 70].entries()) {
    await updateSet(v.cards[0].sets[i].id, { weightKg: w, reps: 5, rpe: 8, rir: 2 });
    await completeSet(v.cards[0].sets[i].id);
  }
  await finishWorkout(wid);
  await saveBodyweight('2026-03-01', 80);
  await db.progressPhotos.add({
    ...stamp({}),
    takenAt: '2026-03-01T10:00:00.000Z',
    note: 'front',
    blob: new Blob([new Uint8Array([1, 2, 3, 250, 255])], { type: 'image/jpeg' }),
  } as never);
}

async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const n of TABLE_NAMES) {
    const rows = await db.table(n).toArray();
    out[n] = await Promise.all(
      rows
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map(async (r) =>
          n === 'progressPhotos'
            ? {
                ...r,
                blob: [...new Uint8Array(await (r.blob as Blob).arrayBuffer())],
                type: (r.blob as Blob).type,
              }
            : r,
        ),
    );
  }
  return out;
}

describe('backup round trip', () => {
  it('restores identical data, including photo bytes', async () => {
    await logSomething();
    const before = await snapshot();
    const backup = await exportAll();
    const text = JSON.stringify(backup);
    const preview = parseBackup(text);
    expect(preview.ok).toBe(true);
    expect(preview.counts.loggedSets).toBe(2);
    expect(preview.counts.progressPhotos).toBe(1);
    await eraseAll();
    expect(await db.loggedSets.count()).toBe(0);
    await importBackup(preview.data!, 'replace');
    const after = await snapshot();
    // weeklyReports are derived and cleared by the rebuild, so compare the rest.
    for (const n of TABLE_NAMES.filter((t) => t !== 'weeklyReports'))
      expect(after[n]).toEqual(before[n]);
  });

  it('runs the safety export before a replace and not before a merge', async () => {
    await logSomething();
    const data = parseBackup(JSON.stringify(await exportAll())).data!;
    const order: string[] = [];
    await importBackup(data, 'merge', { beforeReplace: async () => void order.push('merge') });
    await importBackup(data, 'replace', {
      beforeReplace: async () => {
        order.push(`replace-with-${await db.loggedSets.count()}-sets`);
      },
    });
    expect(order).toEqual(['replace-with-2-sets']);
  });

  it('merge adds only rows with new ids and keeps current settings', async () => {
    await logSomething();
    const data = parseBackup(JSON.stringify(await exportAll())).data!;
    await settingsRepo.update({ unit: 'lb' });
    const r = await importBackup(data, 'merge');
    expect(r.added.loggedSets).toBe(0);
    expect(r.skipped).toBeGreaterThan(0);
    expect((await settingsRepo.get()).unit).toBe('lb');
    // delete the workout, then merging brings it back
    await db.loggedSets.clear();
    await db.workoutExercises.clear();
    await db.workouts.clear();
    const r2 = await importBackup(data, 'merge');
    expect(r2.added.loggedSets).toBe(2);
    expect(await db.workouts.count()).toBe(1);
    expect(await db.personalRecords.count()).toBeGreaterThan(0);
  });

  it('a failed import leaves existing data untouched', async () => {
    await logSomething();
    const data = parseBackup(JSON.stringify(await exportAll())).data!;
    (data.tables.loggedSets[0] as Record<string, unknown>).id = undefined; // bulkPut will throw
    await expect(importBackup(data, 'replace')).rejects.toThrow();
    expect(await db.loggedSets.count()).toBe(2);
  });
});

describe('parseBackup', () => {
  it('rejects non-backups with plain messages', () => {
    expect(parseBackup('nope').error).toMatch(/not valid JSON/);
    expect(parseBackup('{}').error).toMatch(/not a Lifting Tracker backup/);
    expect(
      parseBackup(JSON.stringify({ app: 'lifting-tracker', schemaVersion: 99, tables: {} })).error,
    ).toMatch(/newer version/);
    expect(parseBackup(JSON.stringify({ app: 'lifting-tracker', schemaVersion: 1 })).error).toMatch(
      /no data tables/,
    );
    expect(
      parseBackup(
        JSON.stringify({
          app: 'lifting-tracker',
          schemaVersion: 1,
          tables: { exercises: [{ name: 'x' }] },
        }),
      ).error,
    ).toMatch(/missing its id/);
    expect(
      parseBackup(
        JSON.stringify({ app: 'lifting-tracker', schemaVersion: 1, tables: { exercises: 5 } }),
      ).error,
    ).toMatch(/damaged/);
  });

  it('accepts a backup with missing optional tables', () => {
    const p = parseBackup(
      JSON.stringify({ app: 'lifting-tracker', schemaVersion: 1, exportedAt: 'x', tables: {} }),
    );
    expect(p.ok).toBe(true);
    expect(p.counts.loggedSets).toBe(0);
  });
});

describe('csv', () => {
  it('writes one row per completed set with the documented columns', async () => {
    await logSomething();
    const csv = await setsToCsv();
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(
      'date,workout,exercise,set,type,weight_kg,weight_display,reps,rpe,rir,e1rm_kg,is_pr',
    );
    expect(lines.length).toBe(3);
    expect(lines[2]).toMatch(/Quick workout,Barbell Bench Press,2,working,70,70,5,8,2,/);
    expect(lines[2].endsWith(',true')).toBe(true);
    await settingsRepo.update({ unit: 'lb' });
    expect((await setsToCsv()).split('\n')[2]).toContain(',70,154.5,');
  });

  it('escapes commas, quotes, newlines and formula starts', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-5 kg')).toBe("'-5 kg");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
  });
});
