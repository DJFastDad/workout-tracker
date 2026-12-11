import { describe, expect, it } from 'vitest';
import {
  countMatches,
  emptyCriteria,
  filterPrograms,
  matchesSearch,
  sortPrograms,
  toggle,
  type Criteria,
  type ProgramListItem,
} from '../domain/programFilter';
import { targetWeightKg, type LoadContext } from '../domain/loads';
import { defaults } from '../config';

let n = 0;
const prog = (over: Partial<ProgramListItem>): ProgramListItem => ({
  id: `p${++n}`,
  title: 'Program',
  goal: 'strength',
  level: 'beginner',
  equipmentTags: ['full_gym'],
  daysPerWeek: 3,
  weeks: 8,
  origin: 'seed',
  favorite: false,
  userRating: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  timesRun: 0,
  lastUsedAt: null,
  seedOrder: n,
  ...over,
});
const crit = (over: Partial<Criteria>): Criteria => ({ ...emptyCriteria(), ...over });

const list = [
  prog({ title: 'Upper Lower Strength', goal: 'strength', level: 'intermediate', daysPerWeek: 4 }),
  prog({
    title: 'Home Dumbbell Full Body',
    goal: 'general',
    level: 'beginner',
    daysPerWeek: 3,
    equipmentTags: ['dumbbell_only', 'at_home'],
  }),
  prog({ title: 'Push Pull Legs', goal: 'muscle', level: 'intermediate', daysPerWeek: 6 }),
  prog({ title: 'My Own Plan', goal: 'muscle', level: 'advanced', daysPerWeek: 4, origin: 'user' }),
  prog({
    title: 'Generated Plan',
    goal: 'strength',
    level: 'beginner',
    daysPerWeek: 3,
    origin: 'generated',
    favorite: true,
  }),
  prog({
    title: 'Imported One',
    goal: 'muscle',
    level: 'beginner',
    daysPerWeek: 2,
    origin: 'imported',
  }),
];
const titles = (l: ProgramListItem[]) => l.map((p) => p.title);

describe('search', () => {
  it('is case-insensitive and matches word prefixes', () => {
    expect(matchesSearch('Upper Lower Strength', 'upp')).toBe(true);
    expect(matchesSearch('Upper Lower Strength', 'LOW stre')).toBe(true);
    expect(matchesSearch('Upper Lower Strength', 'ower')).toBe(false);
    expect(matchesSearch('Upper Lower Strength', '')).toBe(true);
    expect(matchesSearch('Upper Lower Strength', '   ')).toBe(true);
    expect(matchesSearch('Push-Pull Legs', 'pull')).toBe(true);
  });
});

describe('segments', () => {
  it('splits Library, Mine and Saved', () => {
    expect(titles(filterPrograms(list, crit({ segment: 'library' }))).sort()).toEqual([
      'Home Dumbbell Full Body',
      'Imported One',
      'Push Pull Legs',
      'Upper Lower Strength',
    ]);
    expect(titles(filterPrograms(list, crit({ segment: 'mine' }))).sort()).toEqual([
      'Generated Plan',
      'My Own Plan',
    ]);
    expect(titles(filterPrograms(list, crit({ segment: 'saved' })))).toEqual(['Generated Plan']);
  });
});

describe('filters combine AND across groups and OR within a group', () => {
  it('ORs within a group', () => {
    expect(titles(filterPrograms(list, crit({ goals: ['strength', 'muscle'] }))).sort()).toEqual([
      'Imported One',
      'Push Pull Legs',
      'Upper Lower Strength',
    ]);
    expect(filterPrograms(list, crit({ days: [3, 6] })).length).toBe(2);
  });
  it('ANDs across groups', () => {
    expect(
      titles(filterPrograms(list, crit({ goals: ['muscle'], levels: ['intermediate'] }))),
    ).toEqual(['Push Pull Legs']);
    expect(
      titles(
        filterPrograms(list, crit({ goals: ['strength'], levels: ['intermediate'], days: [4] })),
      ),
    ).toEqual(['Upper Lower Strength']);
    expect(filterPrograms(list, crit({ goals: ['strength'], days: [6] }))).toEqual([]);
  });
  it('filters by equipment tag and search together', () => {
    expect(titles(filterPrograms(list, crit({ equipment: ['at_home'] })))).toEqual([
      'Home Dumbbell Full Body',
    ]);
    expect(titles(filterPrograms(list, crit({ equipment: ['full_gym'], search: 'push' })))).toEqual(
      ['Push Pull Legs'],
    );
  });
  it('counts matches for the Apply button', () => {
    expect(countMatches(list, crit({ goals: ['muscle'] }))).toBe(2);
    expect(countMatches(list, crit({ search: 'zzz' }))).toBe(0);
  });
  it('toggle adds and removes', () => {
    expect(toggle([1], 2)).toEqual([1, 2]);
    expect(toggle([1, 2], 1)).toEqual([2]);
  });
});

describe('sorting', () => {
  const a = prog({
    title: 'A',
    seedOrder: 1,
    timesRun: 1,
    lastUsedAt: '2026-02-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
  });
  const b = prog({
    title: 'B',
    seedOrder: 2,
    timesRun: 5,
    lastUsedAt: '2026-03-01T00:00:00Z',
    createdAt: '2026-01-03T00:00:00Z',
  });
  const c = prog({
    title: 'C',
    seedOrder: 3,
    timesRun: 0,
    lastUsedAt: null,
    createdAt: '2026-01-02T00:00:00Z',
  });
  const d = prog({
    title: 'D',
    seedOrder: 0,
    timesRun: 0,
    lastUsedAt: null,
    createdAt: '2026-01-02T00:00:00Z',
  });
  it('recommended: most recently used first, then seed order', () => {
    expect(titles(sortPrograms([a, b, c, d], 'recommended'))).toEqual(['B', 'A', 'D', 'C']);
  });
  it('popular: times run, then recommended', () => {
    expect(titles(sortPrograms([a, b, c, d], 'popular'))).toEqual(['B', 'A', 'D', 'C']);
  });
  it('new: newest first', () => {
    expect(titles(sortPrograms([a, b, c, d], 'new'))).toEqual(['B', 'D', 'C', 'A']);
  });
  it('does not mutate its input', () => {
    const input = [c, a];
    sortPrograms(input, 'recommended');
    expect(titles(input)).toEqual(['C', 'A']);
  });
});

describe('program load targets', () => {
  const plates = defaults.plateInventoryKg.map((weight) => ({ weight, count: null }));
  const ctx = (over: Partial<LoadContext> = {}): LoadContext => ({
    equipment: 'barbell',
    barKg: 20,
    inventory: plates,
    unit: 'kg',
    trainingMaxKg: 140,
    ...over,
  });
  it('computes percent of training max and rounds to plates for barbells', () => {
    expect(targetWeightKg({ loadType: 'pct1rm', loadValue: 80 }, ctx())).toBe(112.5);
    expect(targetWeightKg({ loadType: 'pct1rm', loadValue: 100 }, ctx())).toBe(140);
    expect(targetWeightKg({ loadType: 'pct1rm', loadValue: 72.5 }, ctx())).toBe(102.5);
  });
  it('rounds non-barbell lifts to an increment', () => {
    expect(
      targetWeightKg({ loadType: 'pct1rm', loadValue: 80 }, ctx({ equipment: 'dumbbell' })),
    ).toBe(112.5);
    expect(
      targetWeightKg(
        { loadType: 'pct1rm', loadValue: 71 },
        ctx({ equipment: 'machine', trainingMaxKg: 100 }),
      ),
    ).toBe(70);
  });
  it('uses the lb increment for lb users', () => {
    expect(
      targetWeightKg(
        { loadType: 'pct1rm', loadValue: 50 },
        ctx({ equipment: 'machine', unit: 'lb', trainingMaxKg: 100 }),
      ),
    ).toBeCloseTo(49.8951, 3); // 110 lb
  });
  it('returns the absolute value or null', () => {
    expect(targetWeightKg({ loadType: 'absolute', loadValue: 60 }, ctx())).toBe(60);
    expect(targetWeightKg({ loadType: 'absolute', loadValue: null }, ctx())).toBeNull();
    expect(targetWeightKg({ loadType: 'rpe', loadValue: null }, ctx())).toBeNull();
    expect(targetWeightKg({ loadType: 'bodyweight', loadValue: null }, ctx())).toBeNull();
    expect(
      targetWeightKg({ loadType: 'pct1rm', loadValue: 80 }, ctx({ trainingMaxKg: undefined })),
    ).toBeNull();
    expect(targetWeightKg({ loadType: 'pct1rm', loadValue: null }, ctx())).toBeNull();
  });
});

import { clock, summarizeSets, title } from '../domain/format';
describe('formatting', () => {
  const set = (o: Partial<Parameters<typeof summarizeSets>[0][number]> = {}) => ({
    setType: 'working' as const,
    repsMin: 5,
    repsMax: 5,
    loadType: 'absolute' as const,
    loadValue: null,
    rpeTarget: null,
    ...o,
  });
  it('summarises sets', () => {
    expect(summarizeSets([set(), set(), set()])).toBe('3 x 5');
    expect(
      summarizeSets([
        set({ repsMin: 6, repsMax: 8, loadType: 'rpe', rpeTarget: 8 }),
        set({ repsMin: 6, repsMax: 8, loadType: 'rpe', rpeTarget: 8 }),
      ]),
    ).toBe('2 x 6-8 at RPE 8');
    expect(summarizeSets([set({ loadType: 'pct1rm', loadValue: 80 })])).toBe('1 x 5 at 80%');
    expect(summarizeSets([set({ loadType: 'bodyweight' })])).toBe('1 x 5 bodyweight');
    expect(summarizeSets([set({ repsMin: 5, repsMax: 5 }), set({ repsMin: 3, repsMax: 3 })])).toBe(
      '2 x 5, 3',
    );
    expect(summarizeSets([set({ setType: 'warmup' })])).toBe('Warm-up only');
    expect(summarizeSets([set({ setType: 'warmup' }), set()])).toBe('1 x 5');
  });
  it('formats clocks and titles', () => {
    expect(clock(84)).toBe('1:24');
    expect(clock(0)).toBe('0:00');
    expect(clock(-5)).toBe('0:00');
    expect(clock(600)).toBe('10:00');
    expect(title('front_delts')).toBe('Front delts');
  });
});
