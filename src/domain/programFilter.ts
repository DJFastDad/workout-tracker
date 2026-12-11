export type Segment = 'library' | 'mine' | 'saved';
export type SortMode = 'recommended' | 'popular' | 'new';
export type Goal = 'strength' | 'muscle' | 'general';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type EquipmentTag = 'full_gym' | 'garage_gym' | 'dumbbell_only' | 'at_home';

export interface ProgramListItem {
  id: string;
  title: string;
  goal: Goal;
  level: Level;
  equipmentTags: string[];
  daysPerWeek: number;
  weeks: number;
  origin: 'seed' | 'generated' | 'user' | 'imported';
  favorite: boolean;
  userRating: number | null;
  createdAt: string;
  timesRun: number;
  lastUsedAt: string | null;
  /** Position in the seed list, used as the last tie-break for Recommended. */
  seedOrder: number;
}

export interface Criteria {
  segment: Segment;
  search: string;
  sort: SortMode;
  goals: Goal[];
  equipment: EquipmentTag[];
  levels: Level[];
  days: number[];
}

export const emptyCriteria = (): Criteria => ({
  segment: 'library',
  search: '',
  sort: 'recommended',
  goals: [],
  equipment: [],
  levels: [],
  days: [],
});

export function inSegment(p: ProgramListItem, segment: Segment): boolean {
  if (segment === 'saved') return p.favorite;
  if (segment === 'mine') return p.origin === 'user' || p.origin === 'generated';
  return p.origin === 'seed' || p.origin === 'imported';
}

/** Title match, case-insensitive. Each typed word must be the start of a word in the title. */
export function matchesSearch(title: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const titleWords = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return words.every((w) => titleWords.some((t) => t.startsWith(w)));
}

const orMatch = <T>(selected: T[], test: (v: T) => boolean): boolean =>
  selected.length === 0 || selected.some(test);

/** Chips and filters combine with AND across groups and OR within a group. */
export function matchesFilters(p: ProgramListItem, c: Criteria): boolean {
  return (
    matchesSearch(p.title, c.search) &&
    orMatch(c.goals, (g) => p.goal === g) &&
    orMatch(c.equipment, (e) => p.equipmentTags.includes(e)) &&
    orMatch(c.levels, (l) => p.level === l) &&
    orMatch(c.days, (d) => p.daysPerWeek === d)
  );
}

const byRecommended = (a: ProgramListItem, b: ProgramListItem): number => {
  if (a.lastUsedAt !== b.lastUsedAt) {
    if (a.lastUsedAt === null) return 1;
    if (b.lastUsedAt === null) return -1;
    return a.lastUsedAt < b.lastUsedAt ? 1 : -1;
  }
  return a.seedOrder - b.seedOrder;
};

export function sortPrograms(list: ProgramListItem[], sort: SortMode): ProgramListItem[] {
  const copy = [...list];
  if (sort === 'popular')
    return copy.sort((a, b) => b.timesRun - a.timesRun || byRecommended(a, b));
  if (sort === 'new')
    return copy.sort((a, b) =>
      a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : byRecommended(a, b),
    );
  return copy.sort(byRecommended);
}

export function filterPrograms(all: ProgramListItem[], c: Criteria): ProgramListItem[] {
  return sortPrograms(
    all.filter((p) => inSegment(p, c.segment) && matchesFilters(p, c)),
    c.sort,
  );
}

/** Count shown on the Apply button of the filters sheet: ignores the segment-free search so it matches the list. */
export const countMatches = (all: ProgramListItem[], c: Criteria): number =>
  filterPrograms(all, c).length;

export function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}
