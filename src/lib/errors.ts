/**
 * Turns database, auth and network errors into one plain sentence for the UI.
 *
 * The database is the authority on every rule; the app does not re-check them.
 * Its trigger messages are already written for people, so they pass through
 * (a few are reworded below). Constraint violations arrive with the constraint
 * name, which is mapped here to the rule it enforces.
 */
export type ErrorKind = 'expired' | 'auth' | 'network' | 'forbidden' | 'other';

export class AppError extends Error {
  readonly code: string | undefined;
  readonly kind: ErrorKind;

  constructor(message: string, options: { code?: string; kind?: ErrorKind; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.code = options.code;
    this.kind = options.kind ?? 'other';
  }
}

/** Constraint name → the rule in plain words. Checked against message + details. */
const CONSTRAINT_MESSAGES: ReadonlyArray<readonly [string, string]> = [
  ['workout_plans_name_ci_uq', 'A plan with this name already exists.'],
  ['exercises_name_ci_uq', 'An exercise with this name already exists.'],
  ['workout_sessions_workout_plan_id_fkey', 'This plan has workout history, so it can’t be deleted. Archive it instead.'],
  ['workout_plan_exercises_exercise_id_fkey', 'This exercise is part of a plan, so it can’t be deleted. Archive it instead.'],
  ['workout_exercises_exercise_id_fkey', 'This exercise has workout history, so it can’t be deleted. Archive it instead.'],
  ['workout_sets_completed_complete', 'Enter the weight and reps (or the time) before marking the set done.'],
  ['workout_sets_duration_range', 'The time must be between 1 second and 24 hours.'],
  ['workout_sets_distance_range', 'Distance must be more than 0 and at most 1,000 km.'],
  ['workout_sets_one_measure', 'A set records weight and reps, or a time with distance, speed and incline, not both.'],
  ['workout_sets_speed_range', 'Speed must be more than 0 and at most 100 km/h.'],
  ['workout_sets_incline_range', 'Incline must be between 0 and 40 %.'],
  ['workout_plan_exercises_target_duration_range', 'The planned time must be between 1 second and 24 hours.'],
  ['workout_plan_exercises_target_speed_range', 'The planned speed must be more than 0 and at most 100 km/h.'],
  ['workout_plan_exercises_target_incline_range', 'The planned incline must be between 0 and 40 %.'],
  ['workout_exercises_target_duration_range', 'The planned time must be between 1 second and 24 hours.'],
  ['workout_exercises_target_speed_range', 'The planned speed must be more than 0 and at most 100 km/h.'],
  ['workout_exercises_target_incline_range', 'The planned incline must be between 0 and 40 %.'],
  ['workout_sets_weight_max', 'Weight must be 1,000 kg or less.'],
  ['workout_sets_weight_nonnegative', 'Weight can’t be negative.'],
  ['workout_sets_reps_max', 'Reps must be 1,000 or fewer.'],
  ['workout_sets_reps_positive', 'Reps must be at least 1.'],
  ['body_weight_weight_range', 'Body weight must be between 20 and 400 kg.'],
  ['body_weight_weight_kg_check', 'Body weight must be more than 0 kg.'],
  ['workout_sessions_no_overlap', 'Another workout is already running. Finish or cancel it first.'],
  ['workout_sessions_title_not_blank', 'Give the workout a name.'],
  ['exercises_name_not_blank', 'Give the exercise a name.'],
  ['exercises_primary_muscle_not_blank', 'Enter the main muscle the exercise trains.'],
  ['exercises_kind_valid', 'Choose strength, timed or cardio.'],
  ['exercises_bodyweight_strength_only', 'Only a strength exercise can be a bodyweight exercise.'],
  ['workout_plans_name_not_blank', 'Give the plan a name.'],
  ['workout_plan_exercises_planned_sets_check', 'Planned sets must be between 1 and 20.'],
  ['workout_exercises_planned_sets_check', 'Planned sets must be between 1 and 20.'],
  ['workout_plan_exercises_exercise_uq', 'An exercise can appear only once in a plan.'],
  ['tracker_settings_time_format_check', 'Choose 12-hour or 24-hour time.'],
];

/** Trigger messages that read better in the app's own words. */
const REWORDED: Readonly<Record<string, string>> = {
  'This workout session has expired. Expire it before recording more activity':
    'This workout has ended: it passed one of its time limits, so nothing more can be recorded in it.',
  'This workout has expired; it can no longer be changed': 'This workout has ended, so it can no longer be changed.',
  'This workout has expired; it cannot be paused, resumed, completed or cancelled': 'This workout has ended: it passed one of its time limits.',
  'Session is not active or has expired': 'Only a running workout can be paused.',
  'Session is not paused or has expired': 'Only a paused workout can be resumed.',
  'You can only change exercises or sets in an active, unpaused session': 'Sets can only change while the workout is running.',
  'Workout history cannot be edited after the session is paused or closed': 'Sets can only change while the workout is running.',
  'Body-weight measurement time cannot be in the future': 'The measurement time can’t be in the future.',
  'Set performance time cannot be in the future': 'A set’s time can’t be in the future.',
  // The database's text, with a straight apostrophe.
  "This exercise has been used in a workout, so its type can't change; create a new exercise instead":
    'This exercise is in past workouts, so its type can’t change. Create a new exercise instead.',
  "This exercise is in a plan, so its type can't change; remove it from the plan first":
    'This exercise is in a plan, so its type can’t change. Remove it from the plan first.',
};

const AUTH_MESSAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/invalid login credentials/i, 'The email or password is incorrect.'],
  [/email not confirmed/i, 'This account’s email isn’t confirmed yet. Confirm the user in Supabase (Authentication → Users).'],
  [/rate limit|too many requests/i, 'Too many attempts. Wait a minute, then try again.'],
  [/jwt expired|invalid jwt|refresh token/i, 'Your sign-in has expired. Sign in again.'],
];

const sentence = (text: string) => {
  const t = text.trim();
  if (!t) return 'Something went wrong. Try again.';
  const capitalised = t[0]!.toUpperCase() + t.slice(1);
  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
};

interface ErrorLike {
  message?: unknown;
  code?: unknown;
  details?: unknown;
  hint?: unknown;
  status?: unknown;
  name?: unknown;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  const e: ErrorLike = typeof error === 'object' && error !== null ? (error as ErrorLike) : { message: String(error) };
  const message = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : undefined;
  const details = typeof e.details === 'string' ? e.details : '';
  const haystack = `${message} ${details}`;

  if (/failed to fetch|networkerror|load failed|network request failed/i.test(haystack)) {
    return new AppError('Can’t reach the server. Check the connection and try again.', { code, kind: 'network', cause: error });
  }

  for (const [pattern, text] of AUTH_MESSAGES) {
    if (pattern.test(haystack)) return new AppError(text, { code, kind: 'auth', cause: error });
  }

  for (const [constraint, text] of CONSTRAINT_MESSAGES) {
    if (haystack.includes(constraint)) return new AppError(text, { code, cause: error });
  }

  if (code === '42501' || /row-level security|permission denied/i.test(haystack)) {
    return new AppError('This account isn’t allowed to do that.', { code, kind: 'forbidden', cause: error });
  }

  const reworded = REWORDED[message];
  const kind: ErrorKind = /has expired|has ended/i.test(message) ? 'expired' : 'other';
  if (reworded) return new AppError(reworded, { code, kind, cause: error });

  return new AppError(sentence(message || 'Something went wrong. Try again.'), { code, kind, cause: error });
}

export const errorMessage = (error: unknown) => toAppError(error).message;

/** The data type of the success branch of a Supabase response. */
type SuccessData<R> = R extends { error: null; data: infer D } ? D : never;

/** Unwraps a Supabase `{ data, error }` result, throwing an AppError on failure. */
export function must<R extends { data: unknown; error: unknown }>(result: R): SuccessData<R> {
  if (result.error) throw toAppError(result.error);
  return result.data as SuccessData<R>;
}
