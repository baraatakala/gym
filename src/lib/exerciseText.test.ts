import { describe, expect, it } from 'vitest';
import { canonicalMuscle, MUSCLE_GROUPS, tidyExerciseName, tidyText } from './exerciseText';

describe('tidyText', () => {
  it('collapses spaces, spaces commas as in prose and drops a final full stop', () => {
    expect(tidyText('  Seated Calf Raise Machine. ')).toBe('Seated Calf Raise Machine');
    expect(tidyText('chest , front shoulders,and triceps')).toBe('chest, front shoulders, and triceps');
    expect(tidyText('Leg   Press...')).toBe('Leg Press');
    expect(tidyText(' . ')).toBe('');
  });
});

describe('tidyExerciseName (UI-23)', () => {
  it('capitalises every word, as the library is written', () => {
    expect(tidyExerciseName('hack squat')).toBe('Hack Squat');
    expect(tidyExerciseName('horizontal grip Machine Shoulder Press')).toBe('Horizontal Grip Machine Shoulder Press');
    expect(tidyExerciseName('Seated Calf Raise Machine.')).toBe('Seated Calf Raise Machine');
  });

  it('also after a hyphen or bracket, and keeps capitals already typed', () => {
    expect(tidyExerciseName('t-bar row')).toBe('T-Bar Row');
    expect(tidyExerciseName('45-degree back extension (roman chair)')).toBe('45-Degree Back Extension (Roman Chair)');
    expect(tidyExerciseName('EZ-bar curl')).toBe('EZ-Bar Curl');
    expect(tidyExerciseName('RDL')).toBe('RDL');
    expect(tidyExerciseName("farmer's walk")).toBe("Farmer's Walk");
  });

  it('leaves short linking words inside a name as typed', () => {
    expect(tidyExerciseName('leg press on machine')).toBe('Leg Press on Machine');
    expect(tidyExerciseName('a frame push-up')).toBe('A Frame Push-Up');
  });
});

describe('canonicalMuscle (UI-23)', () => {
  it('maps the spellings found in the library to one group', () => {
    expect(canonicalMuscle('quads')).toBe('Quadriceps');
    expect(canonicalMuscle('quadriceps')).toBe('Quadriceps');
    expect(canonicalMuscle('tricep')).toBe('Triceps');
    expect(canonicalMuscle('calf')).toBe('Calves');
    expect(canonicalMuscle('Hamstring')).toBe('Hamstrings');
    expect(canonicalMuscle('Shoulder')).toBe('Shoulders');
    expect(canonicalMuscle('pectoralis major')).toBe('Chest');
    expect(canonicalMuscle(' upper   chest ')).toBe('Chest');
    expect(canonicalMuscle('Latissimus dorsi')).toBe('Back');
  });

  it('keeps any other muscle, tidied with a capital first letter', () => {
    expect(canonicalMuscle('rotator cuff.')).toBe('Rotator cuff');
    expect(canonicalMuscle('chest , front shoulders,and triceps')).toBe('Chest, front shoulders, and triceps');
    expect(canonicalMuscle('')).toBe('');
  });

  it('suggests every group in its own spelling', () => {
    for (const group of MUSCLE_GROUPS) expect(canonicalMuscle(group.toLowerCase())).toBe(group);
  });
});
