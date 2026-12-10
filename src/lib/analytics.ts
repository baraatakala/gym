/**
 * Progress analytics: pure functions over rows of the `workout_set_log` view.
 *
 * Every per-set number (volume, estimated 1RM, speed) is computed by the database view;
 * these functions only filter, group and add them up. Rules:
 *  - only COMPLETED sets count toward sets, reps, volume and records;
 *    skipped and planned sets never do (skipped sets are counted separately);
 *  - a value the database left NULL (e.g. volume for a bodyweight exercise) is
 *    never replaced by a guess: totals skip it and records report "none";
 *  - which sessions and whether demo data are included is decided by the query
 *    (see data/analytics.ts), never mixed here.
 */
import type { Views } from './supabase';
import type { ExerciseKind } from '@/data/types';
import { periodStart, periodsBetween, type DateRange, type Grain, type ISODate } from './dates';
import { formatDistance, formatDuration } from './format';
import { asExerciseKind } from './labels';

export type SetStatus = 'planned' | 'completed' | 'skipped';

export interface SetRow {
  setId: number;
  sessionId: number;
  sessionTitle: string;
  sessionStatus: string;
  sessionDate: ISODate;
  sessionStartedAt: string;
  planId: number | null;
  exerciseId: number;
  exerciseName: string;
  muscle: string;
  isBodyweight: boolean;
  kind: ExerciseKind;
  setNumber: number;
  status: SetStatus;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceKm: number | null;
  volumeKg: number | null;
  e1rmKg: number | null;
  speedKmh: number | null;
  isDemo: boolean;
}

/** The workout_set_log columns analytics reads (see data/analytics.ts). */
export type SetLogView = Pick<
  Views['workout_set_log']['Row'],
  | 'set_id'
  | 'session_id'
  | 'session_title'
  | 'session_status'
  | 'session_date'
  | 'session_started_at'
  | 'workout_plan_id'
  | 'exercise_id'
  | 'exercise_name'
  | 'primary_muscle'
  | 'is_bodyweight'
  | 'set_number'
  | 'status'
  | 'weight_kg'
  | 'reps'
  | 'volume_kg'
  | 'estimated_1rm_kg'
  | 'is_demo'
  | 'exercise_kind'
  | 'duration_seconds'
  | 'distance_km'
  | 'speed_kmh'
>;

const isStatus = (s: string | null): s is SetStatus => s === 'planned' || s === 'completed' || s === 'skipped';

/** Narrows a view row (every view column is nullable in the generated types). */
export function toSetRow(r: SetLogView): SetRow | null {
  if (
    r.set_id === null ||
    r.session_id === null ||
    r.session_date === null ||
    r.session_started_at === null ||
    r.exercise_id === null ||
    r.set_number === null ||
    !isStatus(r.status)
  ) {
    return null;
  }
  return {
    setId: r.set_id,
    sessionId: r.session_id,
    sessionTitle: r.session_title ?? 'Workout',
    sessionStatus: r.session_status ?? 'completed',
    sessionDate: r.session_date,
    sessionStartedAt: r.session_started_at,
    planId: r.workout_plan_id,
    exerciseId: r.exercise_id,
    exerciseName: r.exercise_name ?? 'Exercise',
    muscle: r.primary_muscle ?? 'Other',
    isBodyweight: r.is_bodyweight ?? false,
    kind: asExerciseKind(r.exercise_kind),
    setNumber: r.set_number,
    status: r.status,
    weightKg: r.weight_kg,
    reps: r.reps,
    durationSeconds: r.duration_seconds,
    distanceKm: r.distance_km,
    volumeKg: r.volume_kg,
    e1rmKg: r.estimated_1rm_kg,
    speedKmh: r.speed_kmh,
    isDemo: r.is_demo ?? false,
  };
}

const completed = (rows: readonly SetRow[]) => rows.filter((r) => r.status === 'completed');
const sum = (values: Iterable<number | null>) => {
  let total = 0;
  for (const v of values) if (v !== null) total += v;
  return total;
};
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export interface Summary {
  /** Sessions with at least one completed set. */
  workouts: number;
  completedSets: number;
  skippedSets: number;
  reps: number;
  /** Sum of the view's volume_kg (loaded exercises only). */
  volumeKg: number;
  /** Time of completed timed and cardio sets, in seconds. */
  timedSeconds: number;
  distanceKm: number;
  exercises: number;
  trainingDays: number;
}

export function summarize(rows: readonly SetRow[]): Summary {
  const done = completed(rows);
  return {
    workouts: new Set(done.map((r) => r.sessionId)).size,
    completedSets: done.length,
    skippedSets: rows.filter((r) => r.status === 'skipped').length,
    reps: sum(done.map((r) => r.reps)),
    volumeKg: round(sum(done.map((r) => r.volumeKg))),
    timedSeconds: sum(done.map((r) => r.durationSeconds)),
    distanceKm: round(sum(done.map((r) => r.distanceKm)), 3),
    exercises: new Set(done.map((r) => r.exerciseId)).size,
    trainingDays: new Set(done.map((r) => r.sessionDate)).size,
  };
}

export interface PeriodPoint {
  /** First day of the week (Monday) or month. */
  start: ISODate;
  volumeKg: number;
  sets: number;
  reps: number;
  workouts: number;
}

/**
 * Totals per week or month across the whole range. Periods without training are
 * included with zeros: a week off is a real zero, not missing data.
 */
export function periodSeries(rows: readonly SetRow[], grain: Grain, range: DateRange): PeriodPoint[] {
  const done = completed(rows);
  const earliest = done.reduce<ISODate | null>((min, r) => (min === null || r.sessionDate < min ? r.sessionDate : min), null);
  const from = range.from ?? earliest;
  if (from === null || from > range.to) return [];

  const buckets = new Map<ISODate, { volumeKg: number; sets: number; reps: number; sessions: Set<number> }>();
  for (const start of periodsBetween(from, range.to, grain)) buckets.set(start, { volumeKg: 0, sets: 0, reps: 0, sessions: new Set() });

  for (const r of done) {
    const bucket = buckets.get(periodStart(r.sessionDate, grain));
    if (!bucket) continue;
    bucket.sets += 1;
    bucket.reps += r.reps ?? 0;
    bucket.volumeKg += r.volumeKg ?? 0;
    bucket.sessions.add(r.sessionId);
  }

  return [...buckets].map(([start, b]) => ({
    start,
    volumeKg: round(b.volumeKg),
    sets: b.sets,
    reps: b.reps,
    workouts: b.sessions.size,
  }));
}

export interface ExerciseSession {
  sessionId: number;
  date: ISODate;
  startedAt: string;
  /** Best estimated 1RM of the session; null when no set qualifies (bodyweight, >12 reps). */
  bestE1rmKg: number | null;
  topWeightKg: number | null;
  repsAtTopWeight: number | null;
  maxReps: number;
  totalReps: number;
  /** null for bodyweight, timed and cardio exercises. */
  volumeKg: number | null;
  sets: number;
  /** Timed and cardio: the longest set and the total time, in seconds; null for strength. */
  longestSeconds: number | null;
  totalSeconds: number | null;
  /** Cardio: total distance (null when no set has one) and best speed, entered or else derived (null when none). */
  distanceKm: number | null;
  bestSpeedKmh: number | null;
}

/** One point per session in which the exercise had completed sets, oldest first. */
export function exerciseHistory(rows: readonly SetRow[], exerciseId: number): ExerciseSession[] {
  const bySession = new Map<number, SetRow[]>();
  for (const r of completed(rows)) {
    if (r.exerciseId !== exerciseId) continue;
    const list = bySession.get(r.sessionId) ?? [];
    list.push(r);
    bySession.set(r.sessionId, list);
  }

  const out: ExerciseSession[] = [];
  for (const [sessionId, sets] of bySession) {
    const first = sets[0]!;
    const e1rms = sets.map((s) => s.e1rmKg).filter((v): v is number => v !== null);
    const weights = sets.map((s) => s.weightKg).filter((v): v is number => v !== null);
    const topWeightKg = weights.length ? Math.max(...weights) : null;
    const repsAtTop = topWeightKg === null ? [] : sets.filter((s) => s.weightKg === topWeightKg).map((s) => s.reps ?? 0);
    const volumes = sets.map((s) => s.volumeKg).filter((v): v is number => v !== null);
    const durations = values(sets, (s) => s.durationSeconds);
    const distances = values(sets, (s) => s.distanceKm);
    const speeds = values(sets, (s) => s.speedKmh);
    out.push({
      sessionId,
      date: first.sessionDate,
      startedAt: first.sessionStartedAt,
      bestE1rmKg: e1rms.length ? Math.max(...e1rms) : null,
      topWeightKg,
      repsAtTopWeight: repsAtTop.length ? Math.max(...repsAtTop) : null,
      maxReps: Math.max(...sets.map((s) => s.reps ?? 0)),
      totalReps: sum(sets.map((s) => s.reps)),
      volumeKg: volumes.length ? round(sum(volumes)) : null,
      sets: sets.length,
      longestSeconds: durations.length ? Math.max(...durations) : null,
      totalSeconds: durations.length ? sum(durations) : null,
      distanceKm: distances.length ? round(sum(distances), 3) : null,
      bestSpeedKmh: speeds.length ? Math.max(...speeds) : null,
    });
  }
  return out.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

export interface SetRef {
  weightKg: number;
  reps: number;
  date: ISODate;
  sessionId: number;
}

/** A timed or cardio set a record points to. */
export interface TimedRef {
  durationSeconds: number;
  distanceKm: number | null;
  date: ISODate;
  sessionId: number;
}

export interface ExerciseRecord {
  exerciseId: number;
  name: string;
  muscle: string;
  isBodyweight: boolean;
  kind: ExerciseKind;
  /** Heaviest completed set (load > 0). Ties go to more reps, then the earlier date. Strength only, as the next three. */
  heaviest: SetRef | null;
  /** Best estimated 1RM and the set it came from. */
  bestE1rm: (SetRef & { e1rmKg: number }) | null;
  /** Most reps in one set. Ties go to the heavier set, then the earlier date. */
  mostReps: SetRef | null;
  /** Highest single-session volume; null for bodyweight exercises. */
  bestSessionVolume: { volumeKg: number; date: ISODate; sessionId: number } | null;
  /** Timed and cardio: the longest set. Ties go to the earlier one. */
  longest: TimedRef | null;
  /** Cardio: the farthest set (ties: the faster one) and the fastest by the view's speed. */
  farthest: TimedRef | null;
  fastest: (TimedRef & { speedKmh: number }) | null;
  completedSets: number;
  sessions: number;
  lastDate: ISODate;
}

const earlier = (a: SetRow, b: SetRow) => a.sessionStartedAt < b.sessionStartedAt || (a.sessionStartedAt === b.sessionStartedAt && a.setNumber < b.setNumber);
const ref = (r: SetRow): SetRef => ({ weightKg: r.weightKg ?? 0, reps: r.reps ?? 0, date: r.sessionDate, sessionId: r.sessionId });
const timedRef = (r: SetRow): TimedRef => ({ durationSeconds: r.durationSeconds ?? 0, distanceKm: r.distanceKm, date: r.sessionDate, sessionId: r.sessionId });
const values = (rows: readonly SetRow[], pick: (r: SetRow) => number | null) => rows.map(pick).filter((v): v is number => v !== null);

/** The set with the highest `value`; ties go to `tieBreak` (if given), then the earlier set. */
function bestBy(rows: readonly SetRow[], value: (r: SetRow) => number | null, tieBreak?: (a: SetRow, b: SetRow) => boolean): SetRow | null {
  let best: SetRow | null = null;
  for (const r of rows) {
    const v = value(r);
    if (v === null) continue;
    const b = best === null ? null : value(best)!;
    if (b === null || v > b || (v === b && (tieBreak ?? earlier)(r, best!))) best = r;
  }
  return best;
}

export function personalRecords(rows: readonly SetRow[]): ExerciseRecord[] {
  const byExercise = new Map<number, SetRow[]>();
  for (const r of completed(rows)) {
    const list = byExercise.get(r.exerciseId) ?? [];
    list.push(r);
    byExercise.set(r.exerciseId, list);
  }

  const out: ExerciseRecord[] = [];
  for (const [exerciseId, all] of byExercise) {
    const first = all[0]!;
    // Weight, reps and volume records belong to strength sets only.
    const sets = first.kind === 'strength' ? all : [];
    let heaviest: SetRow | null = null;
    let best: SetRow | null = null;
    let mostReps: SetRow | null = null;
    for (const s of sets) {
      const w = s.weightKg ?? 0;
      const reps = s.reps ?? 0;
      if (w > 0) {
        const hw = heaviest?.weightKg ?? 0;
        const hr = heaviest?.reps ?? 0;
        if (!heaviest || w > hw || (w === hw && (reps > hr || (reps === hr && earlier(s, heaviest))))) heaviest = s;
      }
      if (s.e1rmKg !== null && (!best || s.e1rmKg > (best.e1rmKg ?? 0) || (s.e1rmKg === best.e1rmKg && earlier(s, best)))) best = s;
      const mr = mostReps?.reps ?? 0;
      const mw = mostReps?.weightKg ?? 0;
      if (!mostReps || reps > mr || (reps === mr && (w > mw || (w === mw && earlier(s, mostReps))))) mostReps = s;
    }

    const sessionVolumes = new Map<number, { volumeKg: number; date: ISODate }>();
    for (const s of sets) {
      if (s.volumeKg === null) continue;
      const v = sessionVolumes.get(s.sessionId) ?? { volumeKg: 0, date: s.sessionDate };
      v.volumeKg += s.volumeKg;
      sessionVolumes.set(s.sessionId, v);
    }
    let bestSessionVolume: ExerciseRecord['bestSessionVolume'] = null;
    for (const [sessionId, v] of sessionVolumes) {
      if (!bestSessionVolume || v.volumeKg > bestSessionVolume.volumeKg) bestSessionVolume = { volumeKg: round(v.volumeKg), date: v.date, sessionId };
    }

    const longest = bestBy(all, (s) => s.durationSeconds);
    const quicker = (a: SetRow, b: SetRow) => (a.durationSeconds ?? 0) < (b.durationSeconds ?? 0) || (a.durationSeconds === b.durationSeconds && earlier(a, b));
    const farthest = bestBy(all, (s) => s.distanceKm, quicker);
    const fastest = bestBy(all, (s) => s.speedKmh);

    out.push({
      exerciseId,
      name: first.exerciseName,
      muscle: first.muscle,
      isBodyweight: first.isBodyweight,
      kind: first.kind,
      heaviest: heaviest ? ref(heaviest) : null,
      bestE1rm: best && best.e1rmKg !== null ? { ...ref(best), e1rmKg: best.e1rmKg } : null,
      mostReps: mostReps ? ref(mostReps) : null,
      bestSessionVolume,
      longest: longest ? timedRef(longest) : null,
      farthest: farthest ? timedRef(farthest) : null,
      fastest: fastest && fastest.speedKmh !== null ? { ...timedRef(fastest), speedKmh: fastest.speedKmh } : null,
      completedSets: all.length,
      sessions: new Set(all.map((s) => s.sessionId)).size,
      lastDate: all.reduce((max, s) => (s.sessionDate > max ? s.sessionDate : max), first.sessionDate),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export type BreakdownBy = 'muscle' | 'exercise' | 'plan';

export interface BreakdownRow {
  key: string;
  label: string;
  sets: number;
  reps: number;
  volumeKg: number;
  workouts: number;
}

/** Completed work grouped by muscle, exercise or plan; most sets first. */
export function breakdown(rows: readonly SetRow[], by: BreakdownBy, planNames: ReadonlyMap<number, string> = new Map()): BreakdownRow[] {
  const groups = new Map<string, { label: string; sets: number; reps: number; volumeKg: number; sessions: Set<number> }>();
  for (const r of completed(rows)) {
    let key: string;
    let label: string;
    if (by === 'muscle') {
      key = r.muscle.toLowerCase();
      label = r.muscle;
    } else if (by === 'exercise') {
      key = String(r.exerciseId);
      label = r.exerciseName;
    } else {
      key = r.planId === null ? 'none' : String(r.planId);
      label = r.planId === null ? 'Without a plan' : (planNames.get(r.planId) ?? r.sessionTitle);
    }
    const g = groups.get(key) ?? { label, sets: 0, reps: 0, volumeKg: 0, sessions: new Set<number>() };
    g.sets += 1;
    g.reps += r.reps ?? 0;
    g.volumeKg += r.volumeKg ?? 0;
    g.sessions.add(r.sessionId);
    groups.set(key, g);
  }
  return [...groups]
    .map(([key, g]) => ({ key, label: g.label, sets: g.sets, reps: g.reps, volumeKg: round(g.volumeKg), workouts: g.sessions.size }))
    .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label));
}

export type SortDirection = 'asc' | 'desc';

/** Stable sort by a key; nulls always last, whatever the direction. */
export function sortBy<T>(items: readonly T[], key: (item: T) => number | string | null, direction: SortDirection): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return items
    .map((item, index) => ({ item, index, value: key(item) }))
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      const cmp = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : String(a.value).localeCompare(String(b.value));
      return cmp === 0 ? a.index - b.index : cmp * sign;
    })
    .map((x) => x.item);
}

export interface WeightEntry {
  id: number;
  measuredAt: string;
  weightKg: number;
}

export interface WeightStats {
  latest: WeightEntry;
  first: WeightEntry;
  /** latest − first, rounded to 0.1 kg. */
  change: number;
  min: number;
  max: number;
  count: number;
}

/** Summary of body-weight readings (any order). Null when there are none. */
export function weightStats(entries: readonly WeightEntry[]): WeightStats | null {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const first = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;
  const weights = sorted.map((e) => e.weightKg);
  return {
    latest,
    first,
    change: round(latest.weightKg - first.weightKg, 1),
    min: Math.min(...weights),
    max: Math.max(...weights),
    count: sorted.length,
  };
}

// ------------------------------------------------------------------ History totals ----

/** The fields of a listed workout that History's totals use. */
export interface ListedWorkout {
  status: string;
  completedSets: number;
  totalReps: number;
  volumeKg: number;
  timedSeconds: number;
  distanceKm: number;
}

export interface ListTotals {
  /** Completed and timed-out workouts with a set done: the ones Progress counts. */
  workouts: number;
  sets: number;
  reps: number;
  volume: number;
  /** Time of the timed and cardio sets, and the distance of the cardio sets. */
  timedSeconds: number;
  distanceKm: number;
  /** Listed, but not counted in the numbers above. */
  cancelled: number;
  /** Timed out before any set was done: listed, not counted. */
  empty: number;
}

/** Totals of a list of closed workouts, counted the way Progress counts them (UI-17, UI-19). */
export function listTotals(sessions: readonly ListedWorkout[]): ListTotals {
  return sessions.reduce<ListTotals>(
    (t, s) =>
      s.status === 'cancelled'
        ? { ...t, cancelled: t.cancelled + 1 }
        : s.completedSets === 0
          ? { ...t, empty: t.empty + 1 }
          : {
              ...t,
              workouts: t.workouts + 1,
              sets: t.sets + s.completedSets,
              reps: t.reps + s.totalReps,
              volume: t.volume + s.volumeKg,
              timedSeconds: t.timedSeconds + s.timedSeconds,
              distanceKm: round(t.distanceKm + s.distanceKm, 3),
            },
    { workouts: 0, sets: 0, reps: 0, volume: 0, timedSeconds: 0, distanceKm: 0, cancelled: 0, empty: 0 },
  );
}

/** ", 1 h 5 min timed and cardio, 12.5 km": the time and distance totals, when there are any. */
export function timedNote({ timedSeconds, distanceKm }: { timedSeconds: number; distanceKm: number }): string {
  if (timedSeconds <= 0) return '';
  return `, ${formatDuration(timedSeconds)} timed and cardio${distanceKm > 0 ? `, ${formatDistance(distanceKm)}` : ''}`;
}

/** ", plus 1 cancelled and 1 with no set done (not counted)"; empty when every listed workout counts. */
export function notCountedNote({ cancelled, empty }: ListTotals): string {
  const parts = [cancelled > 0 && `${cancelled} cancelled`, empty > 0 && `${empty} with no set done`].filter(Boolean);
  return parts.length > 0 ? `, plus ${parts.join(' and ')} (not counted)` : '';
}
