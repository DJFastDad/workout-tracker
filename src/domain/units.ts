import { KG_PER_LB, displayRounding } from '../config';

export type Unit = 'kg' | 'lb';

export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToKg = (lb: number): number => lb * KG_PER_LB;

const roundTo = (value: number, step: number): number => Math.round(value / step) * step;

/** Weight in the user's unit, rounded for display (kg to 0.25, lb to 0.5). */
export function displayWeight(kg: number, unit: Unit): number {
  const value = unit === 'lb' ? kgToLb(kg) : kg;
  return clean(roundTo(value, displayRounding[unit]));
}

/** Convert a value typed in the user's unit to kilograms for storage. */
export function toKg(value: number, unit: Unit): number {
  return unit === 'lb' ? lbToKg(value) : value;
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${displayWeight(kg, unit)} ${unit}`;
}

/** Removes floating point dust such as 52.50000000000001. */
export const clean = (n: number): number => Math.round(n * 1e6) / 1e6;
