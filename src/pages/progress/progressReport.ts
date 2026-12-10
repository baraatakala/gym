import { formatClock, formatDistance, formatDuration, formatKg, formatNumber, formatSet, formatSpeed, formatTimed, type Formatters } from '@/lib/format';
import type { BreakdownBy, BreakdownRow, ExerciseRecord, ExerciseSession, PeriodPoint, Summary } from '@/lib/analytics';
import type { Grain, ISODate } from '@/lib/dates';
import { createReport, pdfFileName } from '@/lib/pdf';
import { e1rmSource, exerciseView } from './exerciseView';
import { BREAKDOWN_LABEL, DASH, METRICS, type Metric } from './shared';

export interface ProgressReportInput {
  /** The filters in words, for the subtitle. */
  filters: string;
  demo: boolean;
  fmt: Formatters;
  today: ISODate;
  generatedAt: number;
  summary: Summary;
  metric: Metric;
  grain: Grain;
  periods: PeriodPoint[];
  periodLabel: (start: ISODate) => string;
  by: BreakdownBy;
  groups: BreakdownRow[];
  records: ExerciseRecord[];
  selected: ExerciseRecord | null;
  history: ExerciseSession[];
}

/** Builds the Progress PDF from the numbers the page shows, then downloads it. */
export async function saveProgressReport({
  filters,
  demo,
  fmt,
  today,
  generatedAt,
  summary,
  metric,
  grain,
  periods,
  periodLabel,
  by,
  groups,
  records,
  selected,
  history,
}: ProgressReportInput): Promise<void> {
  const report = await createReport({
    title: 'Progress report',
    subtitle: filters,
    generatedAt: fmt.dateTime(generatedAt),
    demo,
  });
  report.facts([
    ['Workouts', formatNumber(summary.workouts, 0)],
    ['Sets done', formatNumber(summary.completedSets, 0)],
    ['Reps', formatNumber(summary.reps, 0)],
    ['Volume', formatKg(summary.volumeKg, 0)],
    ['Training days', formatNumber(summary.trainingDays, 0)],
    ['Exercises', formatNumber(summary.exercises, 0)],
    ['Skipped sets', formatNumber(summary.skippedSets, 0)],
    ...(summary.timedSeconds > 0 ? [['Timed and cardio', formatDuration(summary.timedSeconds)] as const] : []),
    ...(summary.distanceKm > 0 ? [['Distance', formatDistance(summary.distanceKm)] as const] : []),
  ]);
  report.paragraph(
    'Only completed sets count. Skipped sets are counted separately, and sets never done, open workouts and cancelled workouts are left out. ' +
      'Volume is weight × reps of loaded exercises; bodyweight exercises add none. Estimated 1RM uses the Epley formula, for loaded sets of 1 to 12 reps. ' +
      'Timed and cardio sets record a time, and cardio sets a distance; they add no reps or volume.',
  );
  report.barChart(
    `${METRICS[metric].label} per ${grain}`,
    periods.map((p) => ({ label: periodLabel(p.start), value: METRICS[metric].value(p) })),
    METRICS[metric].unit,
  );
  report.heading(`By ${BREAKDOWN_LABEL[by]}`);
  report.table(
    [by === 'muscle' ? 'Muscle' : by === 'exercise' ? 'Exercise' : 'Plan', 'Sets done', 'Reps', 'Volume (kg)', 'Workouts'],
    groups.map((g) => [g.label, g.sets, g.reps, formatNumber(g.volumeKg, 1), g.workouts]),
    { numeric: [1, 2, 3, 4] },
  );
  // Each record on one line and its date on the last, so every cell wraps the same way.
  const cell = (value: string, date: ISODate, note?: string) => [value, note, fmt.calendar(date)].filter(Boolean).join('\n');
  const strength = records.filter((r) => r.kind === 'strength');
  const timed = records.filter((r) => r.kind !== 'strength');
  report.heading('Personal records');
  if (strength.length > 0) {
    report.table(
      ['Exercise', 'Heaviest set', 'Best est. 1RM', 'Most reps', 'Best workout\nvolume', 'Workouts', 'Last done'],
      strength.map((r) => [
        r.name,
        r.heaviest ? cell(formatSet(r.heaviest.weightKg, r.heaviest.reps, r.isBodyweight), r.heaviest.date) : DASH,
        // UI-21: the set the estimate came from.
        r.bestE1rm ? cell(formatKg(r.bestE1rm.e1rmKg, 1), r.bestE1rm.date, e1rmSource(r.bestE1rm)) : DASH,
        r.mostReps ? cell(formatSet(r.mostReps.weightKg, r.mostReps.reps, r.isBodyweight), r.mostReps.date) : DASH,
        r.bestSessionVolume ? cell(formatKg(r.bestSessionVolume.volumeKg, 0), r.bestSessionVolume.date) : DASH,
        r.sessions,
        fmt.calendar(r.lastDate),
      ]),
      { numeric: [1, 2, 3, 4, 5, 6], fit: [1, 2, 3, 4, 5, 6] },
    );
  }
  if (timed.length > 0) {
    report.table(
      ['Timed and cardio', 'Longest set', 'Farthest', 'Fastest', 'Workouts', 'Last done'],
      timed.map((r) => [
        r.name,
        r.longest ? cell(formatTimed(r.longest.durationSeconds, r.longest.distanceKm), r.longest.date) : DASH,
        r.farthest ? cell(formatDistance(r.farthest.distanceKm ?? 0), r.farthest.date, `in ${formatClock(r.farthest.durationSeconds)}`) : DASH,
        r.fastest ? cell(formatSpeed(r.fastest.speedKmh), r.fastest.date, formatTimed(r.fastest.durationSeconds, r.fastest.distanceKm)) : DASH,
        r.sessions,
        fmt.calendar(r.lastDate),
      ]),
      { numeric: [1, 2, 3, 4, 5], fit: [1, 2, 3, 4, 5] },
    );
  }
  if (selected) {
    // The same columns as the table under the chart on screen.
    const view = exerciseView(selected);
    report.heading(`${selected.name}, workout by workout`);
    report.table(
      ['Date', ...view.columns.map((c) => c.header)],
      history.map((h) => [fmt.calendar(h.date), ...view.columns.map((c) => c.text(h) ?? DASH)]),
      { numeric: view.columns.map((_, i) => i + 1) },
    );
  }
  report.save(pdfFileName('progress', today));
}
