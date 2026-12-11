import type { Exercise } from './types';
import type { ProgramTree } from './programTree';

export type SeedExercise = Pick<
  Exercise,
  | 'primaryMuscles'
  | 'secondaryMuscles'
  | 'equipment'
  | 'movementPattern'
  | 'strengthLift'
  | 'instructions'
> & { seedKey: string; name: string };

export interface SeedBundle {
  version: number;
  exercises: SeedExercise[];
  programs: ProgramTree[];
}
