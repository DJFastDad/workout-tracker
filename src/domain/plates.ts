import { clean } from './units';

/** One plate size. count is how many you own per side (a pair counts as one); null means unlimited. */
export interface Plate {
  weight: number;
  count: number | null;
}

export interface PlateResult {
  /** Plates for one side, heaviest first. */
  perSide: number[];
  /** Total bar weight actually loaded with these plates. */
  total: number;
  exact: boolean;
  /** When not exact, the nearest loadable totals below and above the target. */
  below: number | null;
  above: number | null;
}

/** How many plates of an unlimited size we will consider on one side. */
const UNLIMITED_CAP = 12;
const EPS = 1e-6;
const key = (n: number): number => Math.round(n * 10000);

const normalise = (inventory: Plate[]): Plate[] =>
  inventory
    .filter((p) => p.weight > 0 && (p.count === null || p.count > 0))
    .sort((a, b) => b.weight - a.weight);

/**
 * Depth first search, heaviest plates first, so the first hit uses the fewest large plates.
 * Dead ends are remembered so impossible targets stay fast.
 */
function findExact(perSide: number, plates: Plate[]): number[] | null {
  const dead = new Set<string>();
  const used: number[] = [];
  const walk = (i: number, remaining: number): boolean => {
    if (Math.abs(remaining) < EPS) return true;
    if (i >= plates.length || remaining < 0) return false;
    const memo = `${i}:${key(remaining)}`;
    if (dead.has(memo)) return false;
    const p = plates[i];
    const limit = Math.min(p.count ?? UNLIMITED_CAP, Math.floor(remaining / p.weight + EPS));
    for (let n = limit; n >= 0; n--) {
      for (let k = 0; k < n; k++) used.push(p.weight);
      if (walk(i + 1, remaining - n * p.weight)) return true;
      used.length -= n;
    }
    dead.add(memo);
    return false;
  };
  return walk(0, perSide) ? [...used] : null;
}

/** Every per-side sum reachable with the inventory, up to a ceiling. */
function reachableSums(plates: Plate[], ceiling: number): number[] {
  let sums = new Map<number, number>([[0, 0]]);
  for (const p of plates) {
    const next = new Map(sums);
    const max = p.count ?? UNLIMITED_CAP;
    for (const base of sums.values()) {
      for (let n = 1; n <= max; n++) {
        const s = base + n * p.weight;
        if (s > ceiling + EPS) break;
        next.set(key(s), s);
      }
    }
    sums = next;
  }
  return [...sums.values()].sort((a, b) => a - b);
}

/** All bar totals reachable (bar plus two equal sides), sorted ascending. */
export function loadableTotals(bar: number, inventory: Plate[], ceiling: number): number[] {
  const plates = normalise(inventory);
  const heaviest = plates.length ? plates[0].weight : 0;
  return reachableSums(plates, (ceiling - bar) / 2 + heaviest).map((s) => clean(bar + 2 * s));
}

export function plates(target: number, bar: number, inventory: Plate[]): PlateResult {
  const sorted = normalise(inventory);
  const perSide = (target - bar) / 2;
  if (perSide < -EPS) {
    return { perSide: [], total: bar, exact: false, below: null, above: bar };
  }
  const exact = findExact(Math.max(0, perSide), sorted);
  if (exact) return { perSide: exact, total: clean(target), exact: true, below: null, above: null };

  const totals = loadableTotals(bar, inventory, target);
  const below = [...totals].reverse().find((t) => t <= target + EPS) ?? null;
  const above = totals.find((t) => t > target + EPS) ?? null;
  const pick = below ?? bar;
  const pickSide = findExact((pick - bar) / 2, sorted) ?? [];
  return { perSide: pickSide, total: clean(pick), exact: false, below, above };
}

/** Rounds to the nearest weight you can build with the bar and plates. Ties round up. */
export function roundToLoadable(weight: number, bar: number, inventory: Plate[]): number {
  if (weight <= bar) return bar;
  const totals = loadableTotals(bar, inventory, weight);
  let best = totals[0] ?? bar;
  for (const t of totals) {
    if (Math.abs(t - weight) < Math.abs(best - weight) - EPS) best = t;
    else if (Math.abs(Math.abs(t - weight) - Math.abs(best - weight)) < EPS && t > best) best = t;
  }
  return clean(best);
}

/** For dumbbells, machines and anything without plates. */
export function roundToIncrement(weight: number, step: number): number {
  return clean(Math.round(weight / step) * step);
}

export function percentLoad(
  pct: number,
  trainingMax: number,
  round: (w: number) => number,
): number {
  return round((pct / 100) * trainingMax);
}
