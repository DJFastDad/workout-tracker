// Every tunable number lives here. Weights are kilograms unless a name says otherwise.

export const KG_PER_LB = 0.45359237;

export const defaults = {
  unit: 'kg' as 'kg' | 'lb',
  defaultBarKg: { kg: 20, lb: 45 * KG_PER_LB },
  plateInventoryKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  plateInventoryLb: [45, 35, 25, 10, 5, 2.5],
  defaultRestSec: 120,
  restAdjustSec: 15,
  weekStartDay: 1, // Monday
  backupReminderDays: 14,
  theme: 'system' as 'light' | 'dark' | 'system',
};

export const seedVersion = 1;
export const dbName = 'lifting-tracker';
export const schemaVersion = 1;
