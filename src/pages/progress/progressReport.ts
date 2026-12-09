import { formatKg, formatNumber, formatSet, type Formatters } from '@/lib/format';
import type { BreakdownBy, BreakdownRow, ExerciseRecord, ExerciseSession, PeriodPoint, Summary } from '@/lib/analytics';
import type { Grain, ISODate } from '@/lib/dates';
import { createReport, pdfFileName } from '@/lib/pdf';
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
  ]);
  report.paragraph(
    'Only completed sets count. Skipped sets are counted separately, and sets never done, open workouts and cancelled workouts are left out. ' +
      'Volume is weight × reps of loaded exercises; bodyweight exercises add none. Estimated 1RM uses the Epley formula, for loaded sets of 1 to 12 reps.',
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
  report.heading('Personal records');
  report.table(
    ['Exercise', 'Heaviest set', 'Best est. 1RM', 'Most reps', 'Best workout\nvolume', 'Workouts', 'Last done'],
    records.map((r) => [
      r.name,
      // Each record on one line and its date on the next, so every cell wraps the same way.
      r.heaviest ? `${formatSet(r.heaviest.weightKg, r.heaviest.reps, r.isBodyweight)}\n${fmt.calendar(r.heaviest.date)}` : DASH,
      r.bestE1rm ? `${formatKg(r.bestE1rm.e1rmKg, 1)}\n${fmt.calendar(r.bestE1rm.date)}` : DASH,
      r.mostReps ? `${formatSet(r.mostReps.weightKg, r.mostReps.reps, r.isBodyweight)}\n${fmt.calendar(r.mostReps.date)}` : DASH,
      r.bestSessionVolume ? `${formatKg(r.bestSessionVolume.volumeKg, 0)}\n${fmt.calendar(r.bestSessionVolume.date)}` : DASH,
      r.sessions,
      fmt.calendar(r.lastDate),
    ]),
    { numeric: [1, 2, 3, 4, 5, 6], fit: [1, 2, 3, 4, 5, 6] },
  );
  if (selected) {
    report.heading(`${selected.name}, workout by workout`);
    report.table(
      ['Date', 'Sets', 'Heaviest set', 'Best est. 1RM (kg)', 'Most reps', 'Volume (kg)'],
      history.map((h) => [
        fmt.calendar(h.date),
        h.sets,
        h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, selected.isBodyweight) : DASH,
        h.bestE1rmKg !== null ? formatNumber(h.bestE1rmKg, 1) : DASH,
        h.maxReps,
        h.volumeKg !== null ? formatNumber(h.volumeKg, 1) : DASH,
      ]),
      { numeric: [1, 2, 3, 4, 5] },
    );
  }
  report.save(pdfFileName('progress', today));
}
