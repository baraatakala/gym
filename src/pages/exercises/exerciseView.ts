import type { ExerciseRecord, ExerciseSession } from '@/lib/analytics';
import type { ISODate } from '@/lib/dates';
import { formatClock, formatDistance, formatKg, formatSet, formatSpeed, formatTimed, plural } from '@/lib/format';

/**
 * What Progress shows for one exercise, by its kind: the line chart, the
 * workout-by-workout table and the records beside the chart. The page and its
 * PDF both read it, so the report prints the same columns as the screen.
 */
export interface ExerciseView {
  description: string;
  series: Array<{ key: string; name: string; value: (h: ExerciseSession) => number | null }>;
  /** A chart value as text; the axis shows the plain number in the unit the description names. */
  formatValue: (value: number) => string;
  zeroBased: boolean;
  /** After the date. `text` is null where there is nothing to show. */
  columns: Array<{ key: string; header: string; sortValue: (h: ExerciseSession) => number | null; text: (h: ExerciseSession) => string | null }>;
  records: Array<{ label: string; value: string | null; date?: ISODate; note?: string }>;
}

const sets: ExerciseView['columns'][number] = { key: 'sets', header: 'Sets', sortValue: (h) => h.sets, text: (h) => String(h.sets) };
const orNull = <T>(value: T | null, text: (v: T) => string) => (value !== null ? text(value) : null);

/** "from 27 kg × 10": the set a best estimated 1RM came from (UI-21). */
export const e1rmSource = (r: { weightKg: number; reps: number }) => `from ${formatSet(r.weightKg, r.reps, false)}`;

export function exerciseView(r: ExerciseRecord): ExerciseView {
  if (r.kind === 'timed') return timedView(r);
  if (r.kind === 'cardio') return cardioView(r);
  return r.isBodyweight ? bodyweightView(r) : loadedView(r);
}

function loadedView(r: ExerciseRecord): ExerciseView {
  return {
    description:
      'Per workout, in kg: the best estimated 1RM and the heaviest set. The estimate uses the Epley formula on sets of 1 to 12 reps, so it can come from a lighter set than the heaviest.',
    series: [
      { key: 'e1rm', name: 'Best est. 1RM', value: (h) => h.bestE1rmKg },
      { key: 'top', name: 'Heaviest set', value: (h) => h.topWeightKg },
    ],
    formatValue: (v) => formatKg(v, 1),
    zeroBased: false,
    columns: [
      sets,
      {
        key: 'top',
        header: 'Heaviest set',
        sortValue: (h) => h.topWeightKg,
        text: (h) => (h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, false) : null),
      },
      { key: 'e1rm', header: 'Best est. 1RM', sortValue: (h) => h.bestE1rmKg, text: (h) => orNull(h.bestE1rmKg, (v) => formatKg(v, 1)) },
      { key: 'reps', header: 'Most reps', sortValue: (h) => h.maxReps, text: (h) => String(h.maxReps) },
      { key: 'volume', header: 'Volume', sortValue: (h) => h.volumeKg, text: (h) => orNull(h.volumeKg, (v) => formatKg(v, 0)) },
    ],
    records: [
      { label: 'Heaviest set', value: orNull(r.heaviest, (s) => formatSet(s.weightKg, s.reps, false)), date: r.heaviest?.date },
      {
        label: 'Best est. 1RM',
        value: orNull(r.bestE1rm, (s) => formatKg(s.e1rmKg, 1)),
        date: r.bestE1rm?.date,
        note: orNull(r.bestE1rm, e1rmSource) ?? undefined,
      },
      { label: 'Most reps', value: orNull(r.mostReps, (s) => formatSet(s.weightKg, s.reps, false)), date: r.mostReps?.date },
      { label: 'Best workout volume', value: orNull(r.bestSessionVolume, (v) => formatKg(v.volumeKg, 0)), date: r.bestSessionVolume?.date },
    ],
  };
}

function bodyweightView(r: ExerciseRecord): ExerciseView {
  return {
    description: 'Most reps in one set, per workout. Bodyweight exercises have no 1RM estimate and add no volume.',
    series: [{ key: 'reps', name: 'Most reps in a set', value: (h) => h.maxReps }],
    formatValue: (v) => plural(v, 'rep'),
    zeroBased: true,
    columns: [
      sets,
      {
        key: 'top',
        header: 'Heaviest set',
        sortValue: (h) => h.topWeightKg,
        text: (h) => (h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, true) : null),
      },
      { key: 'reps', header: 'Most reps', sortValue: (h) => h.maxReps, text: (h) => String(h.maxReps) },
    ],
    records: [
      { label: 'Heaviest set', value: orNull(r.heaviest, (s) => formatSet(s.weightKg, s.reps, true)), date: r.heaviest?.date },
      { label: 'Most reps', value: orNull(r.mostReps, (s) => formatSet(s.weightKg, s.reps, true)), date: r.mostReps?.date },
    ],
  };
}

const longestColumn: ExerciseView['columns'][number] = {
  key: 'longest',
  header: 'Longest set',
  sortValue: (h) => h.longestSeconds,
  text: (h) => orNull(h.longestSeconds, formatClock),
};
const timeColumn: ExerciseView['columns'][number] = {
  key: 'total',
  header: 'Time',
  sortValue: (h) => h.totalSeconds,
  text: (h) => orNull(h.totalSeconds, formatClock),
};
const totalColumn: ExerciseView['columns'][number] = {
  key: 'total',
  header: 'Total time',
  sortValue: (h) => h.totalSeconds,
  text: (h) => orNull(h.totalSeconds, formatClock),
};

function timedView(r: ExerciseRecord): ExerciseView {
  return {
    description: 'The longest set per workout, in seconds.',
    series: [{ key: 'longest', name: 'Longest set', value: (h) => h.longestSeconds }],
    formatValue: formatClock,
    zeroBased: true,
    columns: [sets, longestColumn, totalColumn],
    records: [{ label: 'Longest set', value: orNull(r.longest, (s) => formatClock(s.durationSeconds)), date: r.longest?.date }],
  };
}

/** Cardio is time, not sets (UI-26): its columns and records name no sets. */
function cardioView(r: ExerciseRecord): ExerciseView {
  const longest = { label: 'Longest', value: orNull(r.longest, (s) => formatTimed(s.durationSeconds, s.distanceKm)), date: r.longest?.date };
  const speed: ExerciseView['columns'][number] = {
    key: 'speed',
    header: 'Best speed',
    sortValue: (h) => h.bestSpeedKmh,
    text: (h) => orNull(h.bestSpeedKmh, formatSpeed),
  };
  const fastest = r.fastest && {
    label: 'Fastest',
    value: formatSpeed(r.fastest.speedKmh),
    date: r.fastest.date,
    note: formatTimed(r.fastest.durationSeconds, r.fastest.distanceKm),
  };
  // Without a distance, the chart shows time; a speed set on the machine still counts.
  if (r.farthest === null) {
    return {
      description: 'Time per workout, in minutes. Add the distance to see the distance too.',
      series: [{ key: 'time', name: 'Time', value: (h) => (h.totalSeconds !== null ? Math.round((h.totalSeconds / 60) * 10) / 10 : null) }],
      formatValue: (v) => formatClock(v * 60),
      zeroBased: true,
      columns: fastest ? [timeColumn, speed] : [timeColumn],
      records: fastest ? [longest, fastest] : [longest],
    };
  }
  return {
    description: 'Distance per workout, in km. Speed is the speed entered, or else the distance divided by the time.',
    series: [{ key: 'distance', name: 'Distance', value: (h) => h.distanceKm }],
    formatValue: formatDistance,
    zeroBased: true,
    columns: [timeColumn, { key: 'distance', header: 'Distance', sortValue: (h) => h.distanceKm, text: (h) => orNull(h.distanceKm, formatDistance) }, speed],
    records: [
      {
        label: 'Farthest',
        value: formatDistance(r.farthest.distanceKm ?? 0),
        date: r.farthest.date,
        note: `in ${formatClock(r.farthest.durationSeconds)}`,
      },
      ...(fastest ? [fastest] : []),
      longest,
    ],
  };
}
