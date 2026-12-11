import { loadIncrement } from '../config';
import type { LoadType } from '../data/types';
import { percentLoad, roundToIncrement, roundToLoadable, type Plate } from './plates';

export interface LoadSet {
  loadType: LoadType;
  loadValue: number | null;
}

export interface LoadContext {
  equipment: string;
  barKg: number;
  inventory: Plate[];
  /** Training max for this exercise in kg, when the user entered one. */
  trainingMaxKg?: number;
  unit: 'kg' | 'lb';
}

/** Whether weights for this equipment are built from plates on the default bar. */
export const usesPlates = (equipment: string): boolean => equipment === 'barbell';

export function roundForEquipment(
  kg: number,
  ctx: Pick<LoadContext, 'equipment' | 'barKg' | 'inventory' | 'unit'>,
): number {
  return usesPlates(ctx.equipment)
    ? roundToLoadable(kg, ctx.barKg, ctx.inventory)
    : roundToIncrement(kg, loadIncrement[ctx.unit] * (ctx.unit === 'lb' ? 0.45359237 : 1));
}

/**
 * The weight a program set asks for, in kg, or null when the set has no weight target
 * (RPE and bodyweight sets, or percent sets with no training max yet).
 */
export function targetWeightKg(set: LoadSet, ctx: LoadContext): number | null {
  switch (set.loadType) {
    case 'absolute':
      return set.loadValue;
    case 'pct1rm':
      if (set.loadValue === null || !ctx.trainingMaxKg) return null;
      return percentLoad(set.loadValue, ctx.trainingMaxKg, (w) => roundForEquipment(w, ctx));
    default:
      return null;
  }
}
