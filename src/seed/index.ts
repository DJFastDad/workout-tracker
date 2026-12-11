import exercises from './exercises.json';
import type { SeedBundle, SeedExercise } from '../data/seedTypes';
import type { ProgramTree } from '../data/programTree';
import { seedVersion } from '../config';

const programFiles = import.meta.glob<ProgramTree>('./programs/*.json', {
  eager: true,
  import: 'default',
});

export const seedBundle: SeedBundle = {
  version: seedVersion,
  exercises: exercises as SeedExercise[],
  programs: Object.keys(programFiles)
    .sort()
    .map((k) => programFiles[k]),
};
