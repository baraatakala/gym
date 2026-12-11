import type { CardioTarget, ExerciseKind, PlanItem, PlanSummary, SetValues } from '@/data/types';
import { addDays, dateInZone, type ISODate } from './dates';

export interface TimePrefs {
  timeZone: string;
  /** From tracker_settings.time_format: '12h' → true. */
  hour12: boolean;
}

export type Formatters = ReturnType<typeof createFormatters>;

/** Date/time formatting in the tracker's zone, honouring the 12/24-hour preference. */
export function createFormatters({ timeZone, hour12 }: TimePrefs) {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' });
  const dayYear = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const dayLong = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = new Intl.DateTimeFormat(hour12 ? 'en-US' : 'en-GB', {
    timeZone,
    hour: hour12 ? 'numeric' : '2-digit',
    minute: '2-digit',
    hour12,
  });
  // Calendar dates ('YYYY-MM-DD') carry no zone; render them as-is.
  const calendar = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const calendarShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const monthYear = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const monthShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', year: '2-digit' });

  const asDate = (value: string | number | Date) => (value instanceof Date ? value : new Date(value));
  const fromCalendar = (date: ISODate) => new Date(`${date}T00:00:00Z`);

  return {
    timeZone,
    hour12,
    /** "16:05" or "4:05 PM" */
    time: (value: string | number | Date) => time.format(asDate(value)),
    /** "Tue 8 Dec" */
    day: (value: string | number | Date) => day.format(asDate(value)),
    /** "Tue 8 Dec 2026" */
    dayYear: (value: string | number | Date) => dayYear.format(asDate(value)),
    /** "Tuesday 8 December 2026" */
    dayLong: (value: string | number | Date) => dayLong.format(asDate(value)),
    /** "Tue 8 Dec 2026, 16:05" */
    dateTime: (value: string | number | Date) => `${dayYear.format(asDate(value))}, ${time.format(asDate(value))}`,
    /** "8 Dec 2026" for a calendar date */
    calendar: (date: ISODate) => calendar.format(fromCalendar(date)),
    /** "8 Dec" for a calendar date */
    calendarShort: (date: ISODate) => calendarShort.format(fromCalendar(date)),
    /** "December 2026" */
    monthYear: (date: ISODate) => monthYear.format(fromCalendar(date)),
    /** "Dec 26" */
    monthShort: (date: ISODate) => monthShort.format(fromCalendar(date)),
    /** "Today", "Yesterday" or "Tue 8 Dec" for an instant, relative to `now`. */
    relativeDay: (value: string | number | Date, now: number) => {
      const date = dateInZone(asDate(value), timeZone);
      const today = dateInZone(now, timeZone);
      if (date === today) return 'Today';
      if (date === addDays(today, -1)) return 'Yesterday';
      return date.slice(0, 4) === today.slice(0, 4) ? day.format(asDate(value)) : dayYear.format(asDate(value));
    },
  };
}

const numberFormats = new Map<number, Intl.NumberFormat>();
/** 12,940 / 42.5 — grouping, at most `maxFraction` decimals, no trailing zeros. */
export function formatNumber(value: number, maxFraction = 1): string {
  let f = numberFormats.get(maxFraction);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { maximumFractionDigits: maxFraction });
    numberFormats.set(maxFraction, f);
  }
  return f.format(value);
}

/** "42.5 kg" */
export const formatKg = (value: number, maxFraction = 2) => `${formatNumber(value, maxFraction)} kg`;

/** Stopwatch style: "7:05", "42:07", "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

/** Summary style: "45 s", "42 min", "1 h 2 min". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "1 set" / "3 sets" */
export const plural = (count: number, one: string, many = `${one}s`) => `${formatNumber(count, 0)} ${count === 1 ? one : many}`;

/** "40 kg × 10"; bodyweight exercises: "12 reps", or "+10 kg × 8" with added load. */
export function formatSet(weightKg: number, reps: number, isBodyweight: boolean): string {
  if (isBodyweight) return weightKg > 0 ? `+${formatNumber(weightKg, 2)} kg × ${reps}` : `${reps} reps`;
  return `${formatNumber(weightKg, 2)} kg × ${reps}`;
}

/** "5 km", "2.5 km", "0.75 km" */
export const formatDistance = (km: number) => `${formatNumber(km, 2)} km`;

/** "10.4 km/h" */
export const formatSpeed = (kmh: number) => `${formatNumber(kmh, 1)} km/h`;

/** A timed or cardio set: "1:30", "5 km in 30:00". */
export const formatTimed = (durationSeconds: number, distanceKm: number | null) =>
  distanceKm !== null ? `${formatDistance(distanceKm)} in ${formatClock(durationSeconds)}` : formatClock(durationSeconds);

/** "2.5% incline" */
export const formatIncline = (percent: number) => `${formatNumber(percent, 1)}% incline`;

/** A cardio set: "30:00", "5 km in 30:00", "30:00 at 10 km/h, 2% incline". */
export function formatCardio({ durationSeconds, distanceKm, speedKmh, inclinePercent }: SetValues): string {
  let text = formatTimed(durationSeconds ?? 0, distanceKm);
  if (speedKmh !== null) text += ` at ${formatSpeed(speedKmh)}`;
  if (inclinePercent !== null) text += `, ${formatIncline(inclinePercent)}`;
  return text;
}

/** Any set, by its exercise's kind: "40 kg × 10", "12 reps", "1:30", "5 km in 30:00 at 10 km/h". */
export function formatSetValues(values: SetValues, kind: ExerciseKind, isBodyweight: boolean): string {
  if (kind === 'strength') return formatSet(values.weightKg ?? 0, values.reps ?? 0, isBodyweight);
  if (kind === 'cardio') return formatCardio(values);
  return formatTimed(values.durationSeconds ?? 0, null);
}

/** A plan's cardio target: "30 min at 10 km/h, 2% incline", "10 km/h", or '' when nothing is planned. */
export function formatCardioTarget({ durationSeconds, speedKmh, inclinePercent }: CardioTarget): string {
  const time = durationSeconds !== null ? formatDuration(durationSeconds) : '';
  const speed = speedKmh !== null ? formatSpeed(speedKmh) : '';
  const pace = time && speed ? `${time} at ${speed}` : time || speed;
  if (inclinePercent === null) return pace;
  return pace ? `${pace}, ${formatIncline(inclinePercent)}` : formatIncline(inclinePercent);
}

/** What a plan holds: "6 exercises, 18 sets", "7 exercises, 18 sets and 30 min of cardio", "1 exercise, cardio". */
export function planContents(plan: Pick<PlanSummary, 'exerciseCount' | 'plannedSetCount' | 'cardioCount' | 'plannedCardioSeconds'>): string {
  const parts: string[] = [];
  if (plan.plannedSetCount > 0 || plan.cardioCount === 0) parts.push(plural(plan.plannedSetCount, 'set'));
  if (plan.cardioCount > 0) parts.push(plan.plannedCardioSeconds > 0 ? `${formatDuration(plan.plannedCardioSeconds)} of cardio` : 'cardio');
  return `${plural(plan.exerciseCount, 'exercise')}, ${parts.join(' and ')}`;
}

/** What a plan asks of one exercise: "3 sets", or its cardio's "30 min at 10 km/h, 2% incline" ("Cardio" with no target). */
export function planItemDetail(item: Pick<PlanItem, 'plannedSets' | 'target'> & { exercise: Pick<PlanItem['exercise'], 'kind'> }): string {
  if (item.exercise.kind !== 'cardio') return plural(item.plannedSets, 'set');
  return formatCardioTarget(item.target) || 'Cardio';
}
