import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, useTestDb } from '../data/db';
import { loadSeed } from '../data/seed';
import { settingsRepo } from '../data/repo';
import type { SeedBundle } from '../data/seedTypes';

const bundle = (version: number, extra = false): SeedBundle => ({
  version,
  exercises: [
    {
      seedKey: 'a',
      name: 'A',
      primaryMuscles: ['chest'],
      secondaryMuscles: [],
      equipment: 'barbell',
      movementPattern: 'horizontal_press',
      strengthLift: null,
      instructions: 'x',
    },
    ...(extra
      ? [
          {
            seedKey: 'b',
            name: 'B',
            primaryMuscles: ['lats'],
            secondaryMuscles: [],
            equipment: 'cable',
            movementPattern: 'vertical_pull',
            strengthLift: null,
            instructions: 'y',
          },
        ]
      : []),
  ],
  programs: [
    {
      schemaVersion: 1,
      seedKey: 'p1',
      title: 'P1',
      description: 'd',
      goal: 'strength',
      level: 'beginner',
      equipmentTags: ['full_gym'],
      minutesPerWorkout: 45,
      days: [
        {
          weekIndex: 0,
          dayIndex: 0,
          name: 'Day 1',
          exercises: [
            {
              exercise: 'a',
              supersetGroup: null,
              notes: '',
              progressionRule: { type: 'none' },
              sets: [
                {
                  setType: 'working',
                  repsMin: 5,
                  repsMax: 5,
                  loadType: 'absolute',
                  loadValue: 60,
                  rpeTarget: null,
                  restSec: 120,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

describe('database and seed loader', () => {
  beforeEach(async () => {
    await db.delete();
    useTestDb(`t-${Math.random()}`);
  });

  it('creates every table at schema version 1', () => {
    expect(db.verno).toBe(1);
    expect(db.tables.map((t) => t.name).sort()).toEqual(
      [
        'bodyMetrics',
        'exercises',
        'loggedSets',
        'personalRecords',
        'programDays',
        'programExercises',
        'programSets',
        'programs',
        'progressPhotos',
        'settings',
        'userPrograms',
        'weeklyReports',
        'workoutExercises',
        'workouts',
      ].sort(),
    );
  });

  it('loads the seed once and flattens the program tree', async () => {
    expect(await loadSeed(bundle(1))).toBe(true);
    expect(await loadSeed(bundle(1))).toBe(false);
    expect(await db.exercises.count()).toBe(1);
    expect(await db.programs.count()).toBe(1);
    expect(await db.programDays.count()).toBe(1);
    expect(await db.programSets.count()).toBe(1);
    const p = await db.programs.toCollection().first();
    expect(p?.daysPerWeek).toBe(1);
    expect(p?.weeks).toBe(1);
    expect((await settingsRepo.get()).seedVersion).toBe(1);
  });

  it('a newer seed adds new items without touching user data', async () => {
    await loadSeed(bundle(1));
    const a = await db.exercises.where('seedKey').equals('a').first();
    await db.exercises.update(a!.id, { name: 'My renamed A' });
    expect(await loadSeed(bundle(2, true))).toBe(true);
    expect(await db.exercises.count()).toBe(2);
    expect(await db.programs.count()).toBe(1);
    expect((await db.exercises.get(a!.id))?.name).toBe('My renamed A');
  });

  it('settings are created with defaults on first read', async () => {
    const s = await settingsRepo.get();
    expect(s.unit).toBe('kg');
    expect(s.plateInventory.length).toBeGreaterThan(0);
  });
});

describe('real seed bundle', () => {
  it('loads every program into the database with matching row counts', async () => {
    const { seedBundle } = await import('../seed');
    await db.delete();
    useTestDb(`real-${Math.random()}`);
    await loadSeed(seedBundle);
    expect(await db.exercises.count()).toBe(seedBundle.exercises.length);
    expect(await db.programs.count()).toBe(seedBundle.programs.length);
    const expectedSets = seedBundle.programs.reduce(
      (n, p) =>
        n + p.days.reduce((m, d) => m + d.exercises.reduce((k, e) => k + e.sets.length, 0), 0),
      0,
    );
    expect(await db.programSets.count()).toBe(expectedSets);
    // Every program exercise points at a real exercise row; no custom exercises were invented.
    const ids = new Set((await db.exercises.toArray()).map((e) => e.id));
    for (const pe of await db.programExercises.toArray()) expect(ids.has(pe.exerciseId)).toBe(true);
    expect((await db.exercises.toArray()).filter((e) => e.isCustom)).toEqual([]);
  }, 30000);
});
