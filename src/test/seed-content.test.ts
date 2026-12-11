import { describe, expect, it } from 'vitest';
import exercises from '../seed/exercises.json';
import standards from '../seed/standards.json';
import { seedBundle } from '../seed';
import { validateExercise, validateProgramTree, validateStandards } from '../data/validate';
import { EQUIPMENT, MUSCLES, PATTERNS } from '../config/vocab';

describe('seed exercises', () => {
  it('has at least 150 valid exercises', () => {
    expect(exercises.length).toBeGreaterThanOrEqual(150);
    const errs = exercises.flatMap(validateExercise);
    expect(errs).toEqual([]);
  });

  it('has unique keys and names', () => {
    expect(new Set(exercises.map((e) => e.seedKey)).size).toBe(exercises.length);
    expect(new Set(exercises.map((e) => e.name.toLowerCase())).size).toBe(exercises.length);
  });

  it('covers every muscle, pattern and equipment type', () => {
    const primary = new Set(exercises.flatMap((e) => e.primaryMuscles));
    for (const m of MUSCLES) expect(primary.has(m), `muscle ${m}`).toBe(true);
    const patterns = new Set(exercises.map((e) => e.movementPattern));
    for (const p of PATTERNS) expect(patterns.has(p), `pattern ${p}`).toBe(true);
    const equipment = new Set(exercises.map((e) => e.equipment));
    for (const q of EQUIPMENT) expect(equipment.has(q), `equipment ${q}`).toBe(true);
  });

  it('tags the main lifts for Strength Score', () => {
    const lift = (key: string) => exercises.find((e) => e.seedKey === key)?.strengthLift;
    expect(lift('back-squat')).toBe('squat');
    expect(lift('front-squat')).toBe('squat');
    expect(lift('conventional-deadlift')).toBe('deadlift');
    expect(lift('sumo-deadlift')).toBe('deadlift');
    expect(lift('barbell-bench-press')).toBe('bench');
    expect(lift('standing-overhead-press')).toBe('ohp');
    for (const k of ['pull-up', 'chin-up', 'weighted-pull-up', 'barbell-row'])
      expect(lift(k)).toBe('pull');
    const tagged = exercises.filter((e) => e.strengthLift).map((e) => e.seedKey);
    expect(tagged.length).toBe(10);
  });

  it('writes each cue as two sentences', () => {
    for (const e of exercises) expect(e.instructions.match(/\.(\s|$)/g)?.length, e.seedKey).toBe(2);
  });

  it('gives every equipment profile enough exercises to build a plan', () => {
    const pools: Record<string, string[]> = {
      dumbbell_only: ['dumbbell', 'bodyweight'],
      home: ['dumbbell', 'bodyweight', 'band', 'kettlebell'],
      garage_gym: ['barbell', 'dumbbell', 'bodyweight', 'kettlebell', 'band', 'ez_bar'],
    };
    for (const [name, allowed] of Object.entries(pools)) {
      const pool = exercises.filter((e) => allowed.includes(e.equipment));
      for (const p of [
        'squat',
        'hinge',
        'horizontal_press',
        'vertical_press',
        'horizontal_pull',
        'vertical_pull',
        'lunge',
        'core',
      ]) {
        expect(
          pool.some((e) => e.movementPattern === p),
          `${name} has ${p}`,
        ).toBe(true);
      }
    }
  });
});

describe('seed programs', () => {
  const keys = new Set(exercises.map((e) => e.seedKey));

  it('has at least ten programs, all valid and referencing known exercises', () => {
    expect(seedBundle.programs.length).toBeGreaterThanOrEqual(10);
    for (const p of seedBundle.programs) expect(validateProgramTree(p, keys), p.title).toEqual([]);
  });

  it('matches the required list of programs', () => {
    const shape = seedBundle.programs.map((p) => ({
      title: p.title,
      days: Math.max(...p.days.map((d) => d.dayIndex)) + 1,
      weeks: Math.max(...p.days.map((d) => d.weekIndex)) + 1,
    }));
    const want = [
      ['Full Body Linear (Beginner)', 3, 8],
      ['Full Body RPE (Beginner)', 3, 8],
      ['Upper Lower Strength', 4, 12],
      ['Upper Lower Hypertrophy', 4, 8],
      ['Push Pull Legs 6-Day', 6, 8],
      ['Push Pull Legs Upper Lower', 5, 8],
      ['Three-Lift Strength Wave', 4, 12],
      ['Home Dumbbell Full Body', 3, 6],
      ['Bodyweight And Bands', 3, 6],
      ['Powerbuilding', 5, 10],
    ];
    for (const [title, days, weeks] of want) {
      expect(
        shape.find((s) => s.title === title),
        String(title),
      ).toMatchObject({ days, weeks });
    }
  });

  it('keeps percentages between 60 and 100 and reps matched to the goal', () => {
    for (const p of seedBundle.programs) {
      for (const d of p.days) {
        for (const e of d.exercises) {
          for (const s of e.sets) {
            if (s.loadType === 'pct1rm') {
              expect(s.loadValue, p.title).toBeGreaterThanOrEqual(60);
              expect(s.loadValue, p.title).toBeLessThanOrEqual(100);
              if (p.goal === 'strength') expect(s.repsMax, p.title).toBeLessThanOrEqual(6);
            }
            if (s.repsMax > 30) expect(s.setType).toBe('working');
          }
        }
      }
    }
  });

  it('has unique seed keys and titles, with descriptions and rest times', () => {
    expect(new Set(seedBundle.programs.map((p) => p.seedKey)).size).toBe(
      seedBundle.programs.length,
    );
    expect(new Set(seedBundle.programs.map((p) => p.title)).size).toBe(seedBundle.programs.length);
    for (const p of seedBundle.programs) {
      expect(p.description.length, p.title).toBeGreaterThan(40);
      expect(
        p.days.every((d) => d.exercises.every((e) => e.sets.every((s) => s.restSec !== null))),
        p.title,
      ).toBe(true);
    }
  });
});

describe('standards', () => {
  it('is valid and says it is approximate', () => {
    expect(validateStandards(standards)).toEqual([]);
  });
});

describe('validators reject bad input', () => {
  it('rejects unknown muscles and exercises', () => {
    expect(
      validateExercise({
        seedKey: 'x',
        name: 'X',
        primaryMuscles: ['elbow'],
        secondaryMuscles: [],
        equipment: 'barbell',
        movementPattern: 'squat',
        strengthLift: null,
        instructions: 'a. b.',
      }).join(),
    ).toContain('unknown muscle');
    const tree = JSON.parse(JSON.stringify(seedBundle.programs[0]));
    tree.days[0].exercises[0].exercise = 'does-not-exist';
    expect(validateProgramTree(tree, new Set(exercises.map((e) => e.seedKey))).join()).toContain(
      'unknown exercise',
    );
  });
  it('rejects broken programs', () => {
    expect(validateProgramTree(null)).toEqual(['program is not an object']);
    expect(validateProgramTree({}).length).toBeGreaterThan(3);
    const t = JSON.parse(JSON.stringify(seedBundle.programs[0]));
    t.days[0].exercises[0].sets[0].repsMin = 10;
    t.days[0].exercises[0].sets[0].repsMax = 5;
    expect(validateProgramTree(t).join()).toContain('rep range');
    t.days[0].exercises[0].sets[0].repsMin = 5;
    t.days[0].exercises[0].sets[0].loadType = 'pct1rm';
    t.days[0].exercises[0].sets[0].loadValue = 500;
    expect(validateProgramTree(t).join()).toContain('percent');
    t.days.pop();
    expect(validateProgramTree(t).join()).toContain('same number of days');
  });
  it('rejects bad standards', () => {
    expect(validateStandards({ notes: 'x', lifts: {} }).length).toBeGreaterThan(0);
  });
});
