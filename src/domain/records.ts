import { records as cfg } from '../config';
import type { RecordType, SetType } from '../data/types';
import { estimate1RM } from './e1rm';
import { countsAsWorking, setVolume } from './volume';

export interface RecordSet {
  id: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  rir: number | null;
  setType: SetType;
  completedAt: string;
}

export interface RecordRow {
  exerciseId: string;
  recordType: RecordType;
  repCount: number | null;
  valueKg: number;
  loggedSetId: string;
  achievedAt: string;
}

export interface Candidate {
  recordType: RecordType;
  repCount: number | null;
  valueKg: number;
}

const keyOf = (exerciseId: string, type: RecordType, repCount: number | null): string =>
  `${exerciseId}|${type}|${repCount ?? ''}`;

export const e1rmOfSet = (s: Pick<RecordSet, 'weightKg' | 'reps' | 'rir'>): number | null =>
  estimate1RM(s.weightKg, s.reps, { rir: s.rir });

/** Every record value a working set could set. Warm-ups and empty sets set none. */
export function candidates(s: RecordSet): Candidate[] {
  if (!countsAsWorking(s.setType) || !(s.weightKg > 0) || !(s.reps >= 1)) return [];
  const out: Candidate[] = [{ recordType: 'bestSet', repCount: null, valueKg: s.weightKg }];
  const e = e1rmOfSet(s);
  if (e !== null) out.push({ recordType: 'e1rm', repCount: null, valueKg: e });
  out.push({ recordType: 'maxSetVolume', repCount: null, valueKg: setVolume(s.weightKg, s.reps) });
  // Best weight for at least n reps, so a 5-rep set also counts for 1 to 5.
  for (let n = 1; n <= Math.min(s.reps, cfg.repCountMax); n++) {
    out.push({ recordType: 'repsAtN', repCount: n, valueKg: s.weightKg });
  }
  return out;
}

export interface RecordResult {
  records: RecordRow[];
  /** Ids of sets that beat a record that already existed. */
  prSetIds: Set<string>;
}

const byTime = (a: RecordSet, b: RecordSet): number =>
  a.completedAt < b.completedAt ? -1 : a.completedAt > b.completedAt ? 1 : 0;

/**
 * Rebuilds all records from scratch, in time order.
 * A set is a PR only when it is strictly better than a record that already exists;
 * the first working set of an exercise sets the baseline and is not flagged.
 */
export function computeRecords(sets: RecordSet[]): RecordResult {
  const best = new Map<string, RecordRow>();
  const prSetIds = new Set<string>();
  const ordered = sets.map((s, i) => ({ s, i })).sort((a, b) => byTime(a.s, b.s) || a.i - b.i);
  for (const { s } of ordered) {
    let beat = false;
    for (const c of candidates(s)) {
      const k = keyOf(s.exerciseId, c.recordType, c.repCount);
      const current = best.get(k);
      if (!current || c.valueKg > current.valueKg + 1e-9) {
        if (current) beat = true;
        best.set(k, {
          exerciseId: s.exerciseId,
          ...c,
          loggedSetId: s.id,
          achievedAt: s.completedAt,
        });
      }
    }
    if (beat) prSetIds.add(s.id);
  }
  return { records: [...best.values()], prSetIds };
}

/** Which records a new set would beat, given the sets logged before it. Used for the live PR banner. */
export function evaluateSet(prior: RecordSet[], set: RecordSet): Candidate[] {
  const { records } = computeRecords(prior.filter((p) => p.id !== set.id));
  const current = new Map(
    records.map((r) => [keyOf(r.exerciseId, r.recordType, r.repCount), r.valueKg]),
  );
  return candidates(set).filter((c) => {
    const existing = current.get(keyOf(set.exerciseId, c.recordType, c.repCount));
    return existing !== undefined && c.valueKg > existing + 1e-9;
  });
}
