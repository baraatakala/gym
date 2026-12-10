/**
 * Exercise names and muscle groups as they are saved (UI-23). Typed quickly at
 * the gym they came out as "hack squat", "Seated Calf Raise Machine." and
 * "chest , front shoulders,and triceps", and free-text muscles split one group
 * into several ("quads", "quadriceps"), which split Progress → "Sets by muscle".
 * The form shows the tidied result before it is saved.
 */

/** The groups the exercise form suggests; Progress groups sets by them. */
export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Lower back',
  'Shoulders',
  'Traps',
  'Biceps',
  'Triceps',
  'Forearms',
  'Core',
  'Glutes',
  'Quadriceps',
  'Hamstrings',
  'Calves',
  'Legs',
  'Full body',
] as const;

/** Other ways to write a group, lower case. */
const SYNONYMS: Readonly<Record<string, (typeof MUSCLE_GROUPS)[number]>> = {
  pec: 'Chest',
  pecs: 'Chest',
  pectorals: 'Chest',
  'pectoralis major': 'Chest',
  'upper chest': 'Chest',
  'lower chest': 'Chest',
  lat: 'Back',
  lats: 'Back',
  'latissimus dorsi': 'Back',
  'upper back': 'Back',
  'mid back': 'Back',
  'middle back': 'Back',
  'erector spinae': 'Lower back',
  shoulder: 'Shoulders',
  delts: 'Shoulders',
  deltoids: 'Shoulders',
  trap: 'Traps',
  trapezius: 'Traps',
  bicep: 'Biceps',
  'biceps brachii': 'Biceps',
  tricep: 'Triceps',
  'triceps brachii': 'Triceps',
  forearm: 'Forearms',
  abs: 'Core',
  abdominals: 'Core',
  glute: 'Glutes',
  quad: 'Quadriceps',
  quads: 'Quadriceps',
  quadricep: 'Quadriceps',
  hamstring: 'Hamstrings',
  hams: 'Hamstrings',
  calf: 'Calves',
  leg: 'Legs',
  'whole body': 'Full body',
};

/** Words that stay as typed inside a name ("Leg Press on Machine"). */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);

/** One space between words, commas spaced as in prose, no full stop or comma at the end. */
export function tidyText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/[\s.,;]+$/, '')
    .replace(/^[\s,]+/, '');
}

const capitalise = (word: string) => word.replace(/(^|[-(/])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());

/**
 * Title case, the way the library is written: every word starts with a capital,
 * also after a hyphen or bracket ("T-Bar Row", "(Roman Chair)"). Capitals already
 * typed are kept ("EZ-Bar", "RDL"), and short linking words inside a name stay
 * as typed.
 */
export function tidyExerciseName(name: string): string {
  return tidyText(name)
    .split(' ')
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word.toLowerCase()) ? word : capitalise(word)))
    .join(' ');
}

/** A standard group for a known spelling ("quads" → "Quadriceps"); otherwise the text tidied, with a capital first letter. */
export function canonicalMuscle(text: string): string {
  const tidy = tidyText(text);
  const key = tidy.toLowerCase();
  const group = MUSCLE_GROUPS.find((g) => g.toLowerCase() === key) ?? SYNONYMS[key];
  if (group) return group;
  return tidy.charAt(0).toUpperCase() + tidy.slice(1);
}
