/**
 * Date helpers. Two kinds of values appear in the app:
 *  - instants (timestamptz from the database, ISO strings), always shown in the
 *    tracker's time zone (tracker_settings.timezone, Asia/Dubai);
 *  - calendar dates ('YYYY-MM-DD'), e.g. workout_set_log.session_date, which the
 *    database already computed in that time zone. Calendar arithmetic runs in UTC
 *    so it never shifts a day.
 */
export type ISODate = string;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string) {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

export interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** The wall-clock reading of an instant in a time zone. */
export function wallClock(instant: Date | number | string, timeZone: string): WallClock {
  const date = instant instanceof Date ? instant : new Date(instant);
  const parts = partsFormatter(timeZone).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  };
}

/** Calendar date of an instant in a time zone. */
export function dateInZone(instant: Date | number | string, timeZone: string): ISODate {
  const w = wallClock(instant, timeZone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}

/** Milliseconds the zone is ahead of UTC at an instant (Dubai: +4 h). */
export function zoneOffsetMs(instant: number, timeZone: string): number {
  const w = wallClock(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** 'YYYY-MM-DDTHH:mm' read as wall-clock time in `timeZone` → the instant. */
export function zonedLocalToInstant(local: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!match) throw new Error(`Not a local date-time: ${local}`);
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - zoneOffsetMs(guess, timeZone);
  const second = guess - zoneOffsetMs(first, timeZone);
  return new Date(second);
}

/** Like zonedLocalToInstant, but blank or malformed input gives an Invalid Date instead of throwing. */
export function tryZonedLocalToInstant(local: string, timeZone: string): Date {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local) ? zonedLocalToInstant(local, timeZone) : new Date(Number.NaN);
}

/** The instant as 'YYYY-MM-DDTHH:mm' wall-clock time in `timeZone` (for datetime-local inputs). */
export function instantToZonedLocal(instant: Date | number | string, timeZone: string): string {
  const w = wallClock(instant, timeZone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

const toUtcDate = (date: ISODate) => new Date(`${date}T00:00:00Z`);
const fromUtcDate = (d: Date): ISODate => `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function addDays(date: ISODate, days: number): ISODate {
  const d = toUtcDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtcDate(d);
}

export function addMonths(date: ISODate, months: number): ISODate {
  const d = toUtcDate(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return fromUtcDate(d);
}

export function diffDays(later: ISODate, earlier: ISODate): number {
  return Math.round((toUtcDate(later).getTime() - toUtcDate(earlier).getTime()) / 86_400_000);
}

export type Grain = 'week' | 'month';

/** Monday of the date's week, or the first of its month. */
export function periodStart(date: ISODate, grain: Grain): ISODate {
  if (grain === 'month') return `${date.slice(0, 8)}01`;
  const dayOfWeek = (toUtcDate(date).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(date, -dayOfWeek);
}

export function nextPeriod(start: ISODate, grain: Grain): ISODate {
  return grain === 'week' ? addDays(start, 7) : addMonths(`${start.slice(0, 8)}01`, 1);
}

/** Every period start from the one containing `from` to the one containing `to`. */
export function periodsBetween(from: ISODate, to: ISODate, grain: Grain): ISODate[] {
  const out: ISODate[] = [];
  const last = periodStart(to, grain);
  for (let p = periodStart(from, grain); p <= last; p = nextPeriod(p, grain)) out.push(p);
  return out;
}

export type RangePreset = '30d' | '90d' | '6m' | '1y' | 'all';

export const RANGE_PRESETS: ReadonlyArray<{ value: RangePreset; label: string }> = [
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: '6m', label: '6 months' },
  { value: '1y', label: '1 year' },
  { value: 'all', label: 'All time' },
];

export interface DateRange {
  /** Inclusive; null means no lower bound. */
  from: ISODate | null;
  /** Inclusive. */
  to: ISODate;
}

export function presetRange(preset: RangePreset, today: ISODate): DateRange {
  switch (preset) {
    case '30d':
      return { from: addDays(today, -29), to: today };
    case '90d':
      return { from: addDays(today, -89), to: today };
    case '6m':
      return { from: addDays(addMonths(today, -6), 1), to: today };
    case '1y':
      return { from: addDays(addMonths(today, -12), 1), to: today };
    case 'all':
      return { from: null, to: today };
  }
}

/** The instant at which a calendar date starts in a time zone (for timestamptz filters). */
export function startOfDayInstant(date: ISODate, timeZone: string): Date {
  return zonedLocalToInstant(`${date}T00:00`, timeZone);
}
