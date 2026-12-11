/**
 * Workouts: reading sessions and every write made during a workout.
 *
 * The database owns the workflow. Starting, pausing, resuming, completing and
 * cancelling go through its functions; set and exercise rows are written
 * directly and its triggers enforce the rules (locked while paused or closed,
 * exercise status follows its sets, time limits). When a write fails because a
 * time limit has passed, the app asks the database to close expired workouts
 * and reloads, so the screen shows what actually happened.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase, type Views } from '@/lib/supabase';
import { must, toAppError } from '@/lib/errors';
import { fetchAll } from '@/lib/fetchAll';
import type { ISODate } from '@/lib/dates';
import { invalidateWorkoutData, keys, queryClient } from './queryClient';
import { asExerciseKind } from '@/lib/labels';
import {
  type ExerciseKind,
  type ExpiryReason,
  type PreviousPerformance,
  type SessionStatus,
  type SessionSummary,
  type SetStatus,
  type SetValues,
  type WorkoutExercise,
  type WorkoutSet,
} from './types';

type OverviewRow = Views['workout_session_overview']['Row'];

const SESSION_STATUSES: readonly SessionStatus[] = ['in_progress', 'paused', 'completed', 'expired', 'cancelled'];
const EXPIRY_REASONS: readonly ExpiryReason[] = ['pause', 'inactivity', 'max_duration', 'midnight'];

export function toSessionSummary(r: OverviewRow, fetchedAt: number): SessionSummary | null {
  const status = SESSION_STATUSES.find((s) => s === r.status);
  if (r.id === null || !status || r.started_at === null || r.started_on === null || r.last_activity_at === null || r.server_now === null) {
    return null;
  }
  return {
    id: r.id,
    title: r.title ?? 'Workout',
    status,
    planId: r.workout_plan_id,
    isDemo: r.is_demo ?? false,
    notes: r.notes,
    startedAt: r.started_at,
    startedOn: r.started_on,
    endedAt: r.ended_at,
    lastActivityAt: r.last_activity_at,
    pausedAt: r.paused_at,
    pauseSeconds: r.accumulated_pause_seconds ?? 0,
    activeSeconds: r.active_seconds ?? 0,
    expiresAt: r.expires_at,
    expiryReason: EXPIRY_REASONS.find((x) => x === r.expiry_reason) ?? null,
    serverNow: r.server_now,
    fetchedAt,
    exerciseCount: r.exercise_count ?? 0,
    completedExercises: r.completed_exercises ?? 0,
    skippedExercises: r.skipped_exercises ?? 0,
    completedSets: r.completed_sets ?? 0,
    skippedSets: r.skipped_sets ?? 0,
    remainingSets: r.remaining_sets ?? 0,
    completedCardio: r.completed_cardio ?? 0,
    skippedCardio: r.skipped_cardio ?? 0,
    remainingCardio: r.remaining_cardio ?? 0,
    totalReps: r.total_reps ?? 0,
    volumeKg: Number(r.volume_kg ?? 0),
    timedSeconds: r.timed_seconds ?? 0,
    distanceKm: Number(r.distance_km ?? 0),
    loggedAfterwards: r.logged_afterwards ?? false,
  };
}

const notNull = <T>(x: T | null): x is T => x !== null;

/** Closes every open workout whose time limit has passed (the database decides). */
export async function expireStaleWorkouts(): Promise<void> {
  must(await supabase.rpc('expire_stale_workout_sessions'));
}

async function fetchActiveSession(): Promise<SessionSummary | null> {
  await expireStaleWorkouts();
  const rows = must(
    await supabase.from('workout_session_overview').select('*').in('status', ['in_progress', 'paused']).order('started_at', { ascending: false }).limit(1),
  );
  const row = rows[0];
  return row ? toSessionSummary(row, Date.now()) : null;
}

/** The running or paused workout, if any (at most one can exist). */
export function useActiveSession() {
  return useQuery({ queryKey: keys.activeSession, queryFn: fetchActiveSession, refetchInterval: 60_000 });
}

async function fetchSession(id: number): Promise<SessionSummary | null> {
  await expireStaleWorkouts();
  const row = must(await supabase.from('workout_session_overview').select('*').eq('id', id).maybeSingle());
  return row ? toSessionSummary(row, Date.now()) : null;
}

export function useSession(id: number, options: { live?: boolean } = {}) {
  return useQuery({
    queryKey: keys.session(id),
    queryFn: () => fetchSession(id),
    refetchInterval: options.live ? 30_000 : false,
  });
}

const EXERCISE_SELECT =
  'id, position, planned_sets, status, notes, target_duration_seconds, target_speed_kmh, target_incline_percent, exercise:exercises(id, name, primary_muscle, equipment, is_bodyweight, kind), sets:workout_sets(id, set_number, status, weight_kg, reps, duration_seconds, distance_km, speed_kmh, incline_percent, performed_at)';

async function fetchSessionExercises(sessionId: number): Promise<WorkoutExercise[]> {
  const rows = must(await supabase.from('workout_exercises').select(EXERCISE_SELECT).eq('session_id', sessionId).order('position'));
  return rows.map((r) => ({
    id: r.id,
    position: r.position,
    plannedSets: r.planned_sets,
    status: r.status as WorkoutExercise['status'],
    notes: r.notes,
    target: { durationSeconds: r.target_duration_seconds, speedKmh: r.target_speed_kmh, inclinePercent: r.target_incline_percent },
    exercise: {
      id: r.exercise.id,
      name: r.exercise.name,
      primaryMuscle: r.exercise.primary_muscle,
      equipment: r.exercise.equipment,
      isBodyweight: r.exercise.is_bodyweight,
      kind: asExerciseKind(r.exercise.kind),
    },
    sets: [...r.sets]
      .sort((a, b) => a.set_number - b.set_number)
      .map((s): WorkoutSet => ({
        id: s.id,
        setNumber: s.set_number,
        status: s.status as SetStatus,
        weightKg: s.weight_kg,
        reps: s.reps,
        durationSeconds: s.duration_seconds,
        distanceKm: s.distance_km,
        speedKmh: s.speed_kmh,
        inclinePercent: s.incline_percent,
        performedAt: s.performed_at,
      })),
  }));
}

export function useSessionExercises(sessionId: number) {
  return useQuery({ queryKey: keys.sessionExercises(sessionId), queryFn: () => fetchSessionExercises(sessionId) });
}

/** One set of a workout as recorded, with the view's volume, estimated 1RM and speed. */
export interface LoggedSet {
  setId: number;
  workoutExerciseId: number;
  exerciseId: number;
  exerciseName: string;
  muscle: string;
  equipment: string | null;
  isBodyweight: boolean;
  kind: ExerciseKind;
  position: number;
  exerciseStatus: string;
  setNumber: number;
  status: SetStatus;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceKm: number | null;
  performedAt: string | null;
  volumeKg: number | null;
  e1rmKg: number | null;
  /** The speed entered, or else the distance divided by the time (the view decides). */
  speedKmh: number | null;
  inclinePercent: number | null;
}

async function fetchSessionLog(sessionId: number): Promise<LoggedSet[]> {
  const rows = must(
    await supabase
      .from('workout_set_log')
      .select(
        'set_id, workout_exercise_id, exercise_id, exercise_name, primary_muscle, equipment, is_bodyweight, exercise_kind, exercise_position, exercise_status, set_number, status, weight_kg, reps, duration_seconds, distance_km, performed_at, volume_kg, estimated_1rm_kg, speed_kmh, incline_percent',
      )
      .eq('session_id', sessionId)
      .order('exercise_position')
      .order('set_number'),
  );
  return rows
    .filter((r) => r.set_id !== null && r.workout_exercise_id !== null && r.exercise_id !== null && r.set_number !== null)
    .map((r) => ({
      setId: r.set_id!,
      workoutExerciseId: r.workout_exercise_id!,
      exerciseId: r.exercise_id!,
      exerciseName: r.exercise_name ?? 'Exercise',
      muscle: r.primary_muscle ?? '',
      equipment: r.equipment,
      isBodyweight: r.is_bodyweight ?? false,
      kind: asExerciseKind(r.exercise_kind),
      position: r.exercise_position ?? 0,
      exerciseStatus: r.exercise_status ?? 'pending',
      setNumber: r.set_number!,
      status: (r.status ?? 'planned') as SetStatus,
      weightKg: r.weight_kg,
      reps: r.reps,
      durationSeconds: r.duration_seconds,
      distanceKm: r.distance_km,
      performedAt: r.performed_at,
      volumeKg: r.volume_kg,
      e1rmKg: r.estimated_1rm_kg,
      speedKmh: r.speed_kmh,
      inclinePercent: r.incline_percent,
    }));
}

export function useSessionLog(sessionId: number) {
  return useQuery({ queryKey: [...keys.sessionExercises(sessionId), 'log'], queryFn: () => fetchSessionLog(sessionId) });
}

/** For each exercise, the completed sets of the latest earlier real (non-demo) workout. */
async function fetchLastPerformance(sessionId: number, exerciseIds: readonly number[]): Promise<Map<number, PreviousPerformance>> {
  const results = await Promise.all(
    exerciseIds.map(async (exerciseId) => {
      const rows = must(
        await supabase
          .from('workout_set_log')
          .select('session_id, session_started_at, set_number, weight_kg, reps, duration_seconds, distance_km, entered_speed_kmh, incline_percent')
          .eq('exercise_id', exerciseId)
          .eq('status', 'completed')
          .eq('is_demo', false)
          .neq('session_id', sessionId)
          .order('session_started_at', { ascending: false })
          .order('set_number', { ascending: true })
          .limit(40),
      );
      const latest = rows[0];
      if (!latest || latest.session_id === null || latest.session_started_at === null) return null;
      const sets = rows
        .filter((r) => r.session_id === latest.session_id && r.set_number !== null)
        .map((r) => ({
          setNumber: r.set_number!,
          weightKg: r.weight_kg,
          reps: r.reps,
          durationSeconds: r.duration_seconds,
          distanceKm: r.distance_km,
          // The speed as typed, never one worked out from distance and time.
          speedKmh: r.entered_speed_kmh,
          inclinePercent: r.incline_percent,
        }));
      return [exerciseId, { sessionId: latest.session_id, startedAt: latest.session_started_at, sets }] as const;
    }),
  );
  return new Map(results.filter(notNull));
}

export function useLastPerformance(sessionId: number, exerciseIds: readonly number[]) {
  const sorted = [...new Set(exerciseIds)].sort((a, b) => a - b);
  return useQuery({
    queryKey: [...keys.lastPerformance(sessionId), sorted],
    queryFn: () => fetchLastPerformance(sessionId, sorted),
    enabled: sorted.length > 0,
    staleTime: 10 * 60_000,
  });
}

export interface SessionFilters {
  from: ISODate | null;
  to: ISODate;
  statuses: readonly SessionStatus[];
  /** A plan id, 'none' for workouts started without a plan, or null for all. */
  planId: number | 'none' | null;
  includeDemo: boolean;
}

async function fetchSessions(f: SessionFilters): Promise<SessionSummary[]> {
  const fetchedAt = Date.now();
  const rows = await fetchAll<OverviewRow>((from, to) => {
    let q = supabase
      .from('workout_session_overview')
      .select('*')
      .in('status', [...f.statuses])
      .lte('started_on', f.to);
    if (f.from) q = q.gte('started_on', f.from);
    if (!f.includeDemo) q = q.eq('is_demo', false);
    if (f.planId === 'none') q = q.is('workout_plan_id', null);
    else if (typeof f.planId === 'number') q = q.eq('workout_plan_id', f.planId);
    return q.order('started_at', { ascending: false }).order('id', { ascending: false }).range(from, to);
  });
  return rows.map((r) => toSessionSummary(r, fetchedAt)).filter(notNull);
}

async function fetchRecentSessions(limit: number, includeDemo: boolean): Promise<SessionSummary[]> {
  let q = supabase.from('workout_session_overview').select('*').in('status', ['completed', 'expired', 'cancelled']);
  if (!includeDemo) q = q.eq('is_demo', false);
  const rows = must(await q.order('started_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
  const fetchedAt = Date.now();
  return rows.map((r) => toSessionSummary(r, fetchedAt)).filter(notNull);
}

/** The latest closed workouts, newest first. */
export function useRecentSessions(limit: number, includeDemo: boolean) {
  return useQuery({
    queryKey: [...keys.sessions, 'recent', limit, includeDemo],
    queryFn: () => fetchRecentSessions(limit, includeDemo),
  });
}

export function useSessions(filters: SessionFilters, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...keys.sessions, filters],
    queryFn: () => fetchSessions(filters),
    placeholderData: (previous) => previous,
    enabled: options.enabled ?? true,
  });
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** After a failed workout write: if a time limit passed, let the database close the workout, then reload. */
async function recover(error: unknown, sessionId: number | undefined) {
  if (toAppError(error).kind === 'expired') {
    try {
      await expireStaleWorkouts();
    } catch {
      // The reload below still shows the current state.
    }
  }
  await invalidateWorkoutData(sessionId);
}

export type StartRequest = { planId: number } | { title: string | null };

export function useStartWorkout() {
  return useMutation({
    mutationFn: async (request: StartRequest): Promise<number> =>
      'planId' in request
        ? must(await supabase.rpc('start_workout_from_plan', { p_workout_plan_id: request.planId }))
        : must(await supabase.rpc('start_empty_workout', request.title ? { p_title: request.title } : {})),
    onSettled: () => invalidateWorkoutData(),
  });
}

export type SessionAction = 'pause' | 'resume' | 'cancel' | 'complete' | 'complete-skip-remaining';

export function useSessionAction(sessionId: number) {
  return useMutation({
    mutationFn: async (action: SessionAction) => {
      const p = { p_session_id: sessionId };
      switch (action) {
        case 'pause':
          return void must(await supabase.rpc('pause_workout_session', p));
        case 'resume':
          return void must(await supabase.rpc('resume_workout_session', p));
        case 'cancel':
          return void must(await supabase.rpc('cancel_workout_session', p));
        case 'complete':
          return void must(await supabase.rpc('complete_workout_session', { ...p, p_skip_remaining: false }));
        case 'complete-skip-remaining':
          return void must(await supabase.rpc('complete_workout_session', { ...p, p_skip_remaining: true }));
      }
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

export interface SetPatch {
  status?: SetStatus;
  weight_kg?: number | null;
  reps?: number | null;
  duration_seconds?: number | null;
  distance_km?: number | null;
  speed_kmh?: number | null;
  incline_percent?: number | null;
}

/** The columns for a set's values; the other kind's columns are cleared (the database checks the kind). */
export const setValuesPatch = (v: SetValues): SetPatch => ({
  weight_kg: v.weightKg,
  reps: v.reps,
  duration_seconds: v.durationSeconds,
  distance_km: v.distanceKm,
  speed_kmh: v.speedKmh,
  incline_percent: v.inclinePercent,
});

/** Updates one set; the screen changes at once and rolls back if the database refuses. */
export function useUpdateSet(sessionId: number) {
  const exercisesKey = keys.sessionExercises(sessionId);
  return useMutation({
    mutationFn: async ({ setId, patch }: { setId: number; patch: SetPatch }) => {
      must(await supabase.from('workout_sets').update(patch).eq('id', setId));
    },
    onMutate: async ({ setId, patch }) => {
      await queryClient.cancelQueries({ queryKey: exercisesKey });
      const previous = queryClient.getQueryData<WorkoutExercise[]>(exercisesKey);
      if (previous) {
        queryClient.setQueryData<WorkoutExercise[]>(
          exercisesKey,
          previous.map((ex) => ({
            ...ex,
            sets: ex.sets.map((s) =>
              s.id === setId
                ? {
                    ...s,
                    status: patch.status ?? s.status,
                    weightKg: patch.weight_kg !== undefined ? patch.weight_kg : s.weightKg,
                    reps: patch.reps !== undefined ? patch.reps : s.reps,
                    durationSeconds: patch.duration_seconds !== undefined ? patch.duration_seconds : s.durationSeconds,
                    distanceKm: patch.distance_km !== undefined ? patch.distance_km : s.distanceKm,
                    speedKmh: patch.speed_kmh !== undefined ? patch.speed_kmh : s.speedKmh,
                    inclinePercent: patch.incline_percent !== undefined ? patch.incline_percent : s.inclinePercent,
                  }
                : s,
            ),
          })),
        );
      }
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(exercisesKey, context.previous);
      return recover(error, sessionId);
    },
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

/** Skips every planned set of an exercise, or brings its skipped sets back. */
export function useSkipExercise(sessionId: number) {
  return useMutation({
    mutationFn: async ({ workoutExerciseId, skip }: { workoutExerciseId: number; skip: boolean }) => {
      must(
        await supabase
          .from('workout_sets')
          .update({ status: skip ? 'skipped' : 'planned' })
          .eq('workout_exercise_id', workoutExerciseId)
          .eq('status', skip ? 'planned' : 'skipped'),
      );
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

export function useAddSet(sessionId: number) {
  return useMutation({
    mutationFn: async ({ workoutExerciseId, setNumber }: { workoutExerciseId: number; setNumber: number }) => {
      must(await supabase.from('workout_sets').insert({ workout_exercise_id: workoutExerciseId, set_number: setNumber, status: 'planned' }));
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

export function useRemoveSet(sessionId: number) {
  return useMutation({
    mutationFn: async (setId: number) => {
      must(await supabase.from('workout_sets').delete().eq('id', setId));
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

export function useAddExercise(sessionId: number) {
  return useMutation({
    mutationFn: async ({ exerciseId, plannedSets }: { exerciseId: number; plannedSets: number }) => {
      must(await supabase.rpc('add_exercise_to_workout', { p_session_id: sessionId, p_exercise_id: exerciseId, p_planned_sets: plannedSets }));
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

export function useRemoveExercise(sessionId: number) {
  return useMutation({
    mutationFn: async (workoutExerciseId: number) => {
      must(await supabase.from('workout_exercises').delete().eq('id', workoutExerciseId));
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

/** Title and notes are the only things that can change once a workout is closed. */
export function useUpdateSessionDetails(sessionId: number) {
  return useMutation({
    mutationFn: async (patch: { title?: string; notes?: string | null }) => {
      must(await supabase.from('workout_sessions').update(patch).eq('id', sessionId));
    },
    onError: (error) => recover(error, sessionId),
    onSuccess: () => invalidateWorkoutData(sessionId),
  });
}

/** Deletes a workout with no set done, with its exercises and sets. The database refuses any other. */
export function useDeleteSession() {
  return useMutation({
    mutationFn: async (sessionId: number) => {
      must(await supabase.from('workout_sessions').delete().eq('id', sessionId));
    },
    onSettled: () => invalidateWorkoutData(),
  });
}
