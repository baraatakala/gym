import { formatNumber, type Formatters } from '@/lib/format';
import type { BreakdownBy, BreakdownRow, PeriodPoint, Summary } from '@/lib/analytics';
import { MEASURES, trendText, type ExerciseTrend } from '@/lib/exerciseTrends';
import type { Grain, ISODate } from '@/lib/dates';
import { createReport, pdfFileName } from '@/lib/pdf';
import { BREAKDOWN_LABEL, DASH, METRICS, type Metric, type Tile } from './shared';

export interface ProgressReportInput {
  /** The filters in words, for the subtitle. */
  filters: string;
  demo: boolean;
  fmt: Formatters;
  today: ISODate;
  generatedAt: number;
  tiles: Tile[];
  summary: Summary;
  metric: Metric;
  grain: Grain;
  periods: PeriodPoint[];
  periodLabel: (start: ISODate) => string;
  by: BreakdownBy;
  groups: BreakdownRow[];
  trends: ExerciseTrend[];
}

/** The PDF fonts have no minus sign (U+2212): a hyphen prints instead. */
const plainMinus = (text: string) => text.replace(/−/g, '-');

/** Builds the Progress PDF from the numbers the page shows, in its order, then downloads it. */
export async function saveProgressReport({
  filters,
  demo,
  fmt,
  today,
  generatedAt,
  tiles,
  summary,
  metric,
  grain,
  periods,
  periodLabel,
  by,
  groups,
  trends,
}: ProgressReportInput): Promise<void> {
  const report = await createReport({
    title: 'Progress report',
    subtitle: filters,
    generatedAt: fmt.dateTime(generatedAt),
    demo,
  });
  report.facts([...tiles.map((t) => [t.label, t.value] as const), ['Skipped sets', formatNumber(summary.skippedSets, 0)]]);
  report.paragraph(
    'Only completed sets count. Skipped sets are counted separately, and sets never done, open workouts and cancelled workouts are left out. ' +
      'Volume is weight × reps of loaded exercises; bodyweight exercises add none. Estimated 1RM uses the Epley formula, for loaded sets of 1 to 12 reps. ' +
      'Cardio is counted by its time and distance, not as sets; timed holds by their time. Neither adds reps or volume.',
  );
  report.barChart(
    `${METRICS[metric].label} per ${grain}`,
    periods.map((p) => ({ label: periodLabel(p.start), value: METRICS[metric].value(p) })),
    METRICS[metric].unit,
  );
  if (trends.length > 0) {
    // The same rows as the Exercises list on screen.
    report.heading('Exercises');
    report.table(
      ['Exercise', 'Measured by', 'Latest', 'Change since the first workout', 'Workouts', 'Last done'],
      trends.map((t) => [
        t.record.name,
        MEASURES[t.measure].label,
        t.latest ? MEASURES[t.measure].format(t.latest.value) : DASH,
        plainMinus(trendText(t)),
        t.record.sessions,
        fmt.calendar(t.record.lastDate),
      ]),
      { numeric: [2, 4, 5], fit: [2, 4, 5] },
    );
    report.paragraph(
      'Each exercise is measured by the best estimated 1RM (or the heaviest set where a workout has none), the most reps for bodyweight exercises, ' +
        'the longest hold for timed exercises, and the distance (or else the time) for cardio. The change compares its first and latest workouts in this range.',
    );
  }
  if (groups.length > 0) {
    report.heading(`Sets by ${BREAKDOWN_LABEL[by]}`);
    report.table(
      [by === 'muscle' ? 'Muscle' : by === 'exercise' ? 'Exercise' : 'Plan', 'Sets done', 'Reps', 'Volume (kg)', 'Workouts'],
      groups.map((g) => [g.label, g.sets, g.reps, formatNumber(g.volumeKg, 1), g.workouts]),
      { numeric: [1, 2, 3, 4] },
    );
  }
  report.save(pdfFileName('progress', today));
}
