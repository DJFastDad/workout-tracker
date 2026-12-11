export const MUSCLES = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'forearms',
  'upper_back',
  'lats',
  'traps',
  'lower_back',
  'abs',
  'obliques',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'calves',
] as const;

export const PATTERNS = [
  'squat',
  'hinge',
  'horizontal_press',
  'vertical_press',
  'horizontal_pull',
  'vertical_pull',
  'lunge',
  'isolation_upper',
  'isolation_lower',
  'carry',
  'core',
] as const;

export const EQUIPMENT = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'bodyweight',
  'kettlebell',
  'band',
  'smith',
  'ez_bar',
] as const;

export const STRENGTH_LIFTS = ['squat', 'deadlift', 'bench', 'ohp', 'pull'] as const;
export const SET_TYPES = ['warmup', 'working', 'drop', 'failure'] as const;
export const LOAD_TYPES = ['absolute', 'pct1rm', 'rpe', 'bodyweight'] as const;
export const GOALS = ['strength', 'muscle', 'general'] as const;
export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const PROGRESSION_TYPES = ['none', 'linear', 'double', 'missed', 'rpe'] as const;
export const EQUIPMENT_TAGS = ['full_gym', 'garage_gym', 'dumbbell_only', 'at_home'] as const;

export const MUSCLE_LABELS: Record<string, string> = Object.fromEntries(
  MUSCLES.map((m) => [m, m.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())]),
);
