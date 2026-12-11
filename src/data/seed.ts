import { db } from './db';
import { settingsRepo, insertProgramTree } from './repo';
import { stamp } from './ids';
import { seedVersion } from '../config';
import type { Exercise } from './types';
import type { SeedBundle } from './seedTypes';

/**
 * Adds seed exercises and programs that are not in the database yet (matched by seedKey).
 * Runs only when the stored seed version is older than the bundle's. Never touches user rows.
 * Returns true if anything was loaded.
 */
export async function loadSeed(bundle: SeedBundle): Promise<boolean> {
  const settings = await settingsRepo.get();
  if (settings.seedVersion >= bundle.version) return false;

  const existingEx = new Set((await db.exercises.toArray()).map((e) => e.seedKey).filter(Boolean));
  const existingPr = new Set((await db.programs.toArray()).map((p) => p.seedKey).filter(Boolean));

  const newEx: Exercise[] = bundle.exercises
    .filter((e) => !existingEx.has(e.seedKey))
    .map((e) => ({ ...stamp({}), ...e, isCustom: false, archived: false }));

  // One transaction so a crash never leaves a half-loaded library.
  await db.transaction(
    'rw',
    [db.settings, db.exercises, db.programs, db.programDays, db.programExercises, db.programSets],
    async () => {
      if (newEx.length) await db.exercises.bulkAdd(newEx);
      for (const [i, tree] of bundle.programs.entries()) {
        if (tree.seedKey && existingPr.has(tree.seedKey)) continue;
        await insertProgramTree(tree, 'seed', { seedOrder: i });
      }
      await settingsRepo.update({ seedVersion: bundle.version });
    },
  );
  return true;
}

/** Loads the bundled seed content on first run or after a seed update. The big seed chunk is only fetched when needed. */
export async function ensureSeed(): Promise<boolean> {
  const settings = await settingsRepo.get();
  if (settings.seedVersion >= seedVersion) return false;
  const { seedBundle } = await import('../seed');
  return loadSeed(seedBundle);
}
