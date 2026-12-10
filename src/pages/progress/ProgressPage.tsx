import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { useSetLog } from '@/data/analytics';
import { usePlans } from '@/data/plans';
import { useFormatters } from '@/data/settings';
import type { Dataset } from '@/data/bodyWeight';
import { breakdown, exerciseHistory, personalRecords, periodSeries, summarize, type BreakdownBy, type ExerciseRecord } from '@/lib/analytics';
import { addDays, RANGE_PRESETS, type Grain, type ISODate } from '@/lib/dates';
import { formatDistance, formatDuration, formatKg, formatNumber, plural } from '@/lib/format';
import { cx } from '@/lib/cx';
import { describeRange, resolveRange, type RangeState } from '@/lib/range';
import { errorMessage } from '@/lib/errors';
import { toast } from '@/lib/toast';
import { useToday } from '@/hooks/useToday';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { Segmented, SelectField } from '@/components/ui/fields';
import { RangeFilter } from '@/components/RangeFilter';
import { FilterBar } from '@/components/FilterBar';
import { DataTable } from '@/components/DataTable';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { ColumnChart } from '@/components/charts/ColumnChart';
import { BarList } from '@/components/charts/BarList';
import { ExerciseProgress } from './ExerciseProgress';
import { RecordsTable } from './RecordsTable';
import { saveProgressReport } from './progressReport';
import { BREAKDOWN_LABEL, METRICS, type Counted, type Metric } from './shared';

/**
 * Progress: totals, a trend chart, one exercise over time, a breakdown and personal records, all for the chosen
 * filters, with a PDF of the same numbers. The calculations are in lib/analytics.ts.
 */
export function ProgressPage() {
  const today = useToday();
  const fmt = useFormatters();
  const plans = usePlans();
  const [showDemo] = useLocalFlag(DEMO_FLAG_KEY);
  const [range, setRange] = useState<RangeState>({ choice: '90d', customFrom: addDays(today, -89), customTo: today });
  const [plan, setPlan] = useState('all');
  const [counted, setCounted] = useState<Counted>('closed');
  const [datasetChoice, setDatasetChoice] = useState<Dataset>('real');
  const [grain, setGrain] = useState<Grain>('week');
  const [metric, setMetric] = useState<Metric>('volume');
  const [by, setBy] = useState<BreakdownBy>('muscle');
  const [exerciseChoice, setExerciseChoice] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  // The demo sample is only offered when it has been switched on in Settings, and never mixed in.
  const dataset: Dataset = showDemo ? datasetChoice : 'real';
  const dates = resolveRange(range, today);
  const log = useSetLog({
    from: dates.from,
    to: dates.to,
    sessionStatuses: counted === 'completed' ? ['completed'] : ['completed', 'expired'],
    planId: plan === 'all' ? null : plan === 'none' ? 'none' : Number(plan),
    dataset,
  });

  const rows = log.data ?? [];
  const planNames = new Map((plans.data ?? []).map((p) => [p.id, p.name]));
  const summary = summarize(rows);
  const periods = periodSeries(rows, grain, dates);
  const groups = breakdown(rows, by, planNames);
  const records = personalRecords(rows);
  const mostTrained = records.reduce<ExerciseRecord | null>((best, r) => (!best || r.completedSets > best.completedSets ? r : best), null);
  const selected = records.find((r) => r.exerciseId === exerciseChoice) ?? mostTrained;
  const history = selected ? exerciseHistory(rows, selected.exerciseId) : [];

  const periodLabel = (start: ISODate) => (grain === 'week' ? fmt.calendarShort(start) : fmt.monthShort(start));
  const periodTitle = (start: ISODate) => (grain === 'week' ? `Week of ${fmt.calendar(start)}` : fmt.monthYear(start));
  const presetLabel = (p: string) => RANGE_PRESETS.find((x) => x.value === p)?.label ?? p;

  function filtersText() {
    return [
      describeRange(range, dates, fmt.calendar, presetLabel),
      plan === 'all' ? 'all plans' : plan === 'none' ? 'workouts without a plan' : (planNames.get(Number(plan)) ?? 'one plan'),
      counted === 'completed' ? 'completed workouts only' : 'completed workouts and workouts ended by a time limit',
    ].join(', ');
  }

  async function exportPdf() {
    setExporting(true);
    try {
      await saveProgressReport({
        filters: filtersText(),
        demo: dataset === 'demo',
        fmt,
        today,
        generatedAt: Date.now(),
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
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  const empty = summary.completedSets === 0;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title="Progress"
        actions={
          <Button icon={<FileDown className="size-5" aria-hidden />} onClick={exportPdf} loading={exporting} disabled={empty || log.isPending}>
            Export PDF
          </Button>
        }
      />

      <FilterBar
        activeCount={(plan !== 'all' ? 1 : 0) + (counted !== 'closed' ? 1 : 0) + (dataset === 'demo' ? 1 : 0)}
        primary={<RangeFilter value={range} onChange={setRange} today={today} />}
        more={
          <>
            <SelectField label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} fieldClassName="w-48">
              <option value="all">All plans</option>
              {plans.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="none">Without a plan</option>
            </SelectField>
            <SelectField label="Workouts counted" value={counted} onChange={(e) => setCounted(e.target.value as Counted)} fieldClassName="w-64">
              <option value="closed">Completed or timed out</option>
              <option value="completed">Completed only</option>
            </SelectField>
            {showDemo && (
              <Segmented
                label="Records"
                showLabel
                value={dataset}
                onChange={setDatasetChoice}
                options={[
                  { value: 'real', label: 'Your records' },
                  { value: 'demo', label: 'Demo data' },
                ]}
              />
            )}
          </>
        }
      />

      {dataset === 'demo' && (
        <p className="mb-6 rounded-xl bg-warn-soft px-4 py-3 text-[15px] font-semibold text-warn">
          Demo data: sample records, not your training. Switch to Your records to see your own progress.
        </p>
      )}

      {log.isError ? (
        <ErrorState error={log.error} onRetry={() => log.refetch()} />
      ) : log.isPending ? (
        <Spinner />
      ) : empty ? (
        <EmptyState title="No completed sets in this range">
          {dataset === 'real'
            ? 'Progress is built from the sets you mark as done. Try a longer date range, or finish a workout first.'
            : 'The demo sample has no sets in this range. Try All time.'}
        </EmptyState>
      ) : (
        <div className={log.isPlaceholderData ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <dl
            // Seven or eight tiles with timed and cardio sets: two rows of four.
            className={cx('mb-10 grid grid-cols-2 gap-x-6 gap-y-5', summary.timedSeconds > 0 ? 'sm:grid-cols-4' : 'sm:grid-cols-3 lg:grid-cols-6')}
          >
            <Stat label="Workouts" value={formatNumber(summary.workouts, 0)} />
            <Stat
              label="Sets done"
              value={formatNumber(summary.completedSets, 0)}
              note={summary.skippedSets ? `${formatNumber(summary.skippedSets, 0)} skipped` : undefined}
            />
            <Stat label="Reps" value={formatNumber(summary.reps, 0)} />
            <Stat label="Volume" value={formatKg(summary.volumeKg, 0)} />
            {summary.timedSeconds > 0 && <Stat label="Timed and cardio" value={formatDuration(summary.timedSeconds)} />}
            {summary.distanceKm > 0 && <Stat label="Distance" value={formatDistance(summary.distanceKm)} />}
            <Stat label="Training days" value={formatNumber(summary.trainingDays, 0)} />
            <Stat label="Exercises" value={formatNumber(summary.exercises, 0)} />
          </dl>

          <div className="flex flex-col gap-12">
            <ChartFrame
              title={`${METRICS[metric].label} per ${grain}`}
              description={
                metric === 'volume'
                  ? 'Weight × reps of completed sets. Bodyweight exercises add no volume.'
                  : metric === 'sets'
                    ? 'Completed sets. Skipped sets are not counted.'
                    : 'Workouts with at least one completed set.'
              }
              busy={log.isFetching}
              controls={
                <>
                  <Segmented
                    label="Measure"
                    value={metric}
                    onChange={setMetric}
                    options={[
                      { value: 'volume', label: 'Volume' },
                      { value: 'sets', label: 'Sets' },
                      { value: 'workouts', label: 'Workouts' },
                    ]}
                  />
                  <Segmented
                    label="Group by"
                    value={grain}
                    onChange={setGrain}
                    options={[
                      { value: 'week', label: 'Weeks' },
                      { value: 'month', label: 'Months' },
                    ]}
                  />
                </>
              }
              table={
                <DataTable
                  caption={`${METRICS[metric].label} per ${grain}`}
                  rows={periods}
                  rowKey={(p) => p.start}
                  defaultSort={{ key: 'start', direction: 'desc' }}
                  columns={[
                    {
                      key: 'start',
                      header: grain === 'week' ? 'Week of' : 'Month',
                      sortValue: (p) => p.start,
                      cell: (p) => (grain === 'week' ? fmt.calendar(p.start) : fmt.monthYear(p.start)),
                    },
                    { key: 'workouts', header: 'Workouts', numeric: true, sortValue: (p) => p.workouts, cell: (p) => formatNumber(p.workouts, 0) },
                    { key: 'sets', header: 'Sets done', numeric: true, sortValue: (p) => p.sets, cell: (p) => formatNumber(p.sets, 0) },
                    { key: 'reps', header: 'Reps', numeric: true, sortValue: (p) => p.reps, cell: (p) => formatNumber(p.reps, 0) },
                    { key: 'volume', header: 'Volume (kg)', numeric: true, sortValue: (p) => p.volumeKg, cell: (p) => formatNumber(p.volumeKg, 1) },
                  ]}
                />
              }
            >
              <ColumnChart
                label={`${METRICS[metric].label} per ${grain}`}
                formatValue={METRICS[metric].format}
                data={periods.map((p) => ({ key: p.start, label: periodLabel(p.start), title: periodTitle(p.start), value: METRICS[metric].value(p) }))}
              />
            </ChartFrame>

            {selected && <ExerciseProgress records={records} selected={selected} history={history} busy={log.isFetching} onSelect={setExerciseChoice} />}

            <ChartFrame
              title={`Sets by ${BREAKDOWN_LABEL[by]}`}
              description="Completed sets; hover or focus a row for reps, volume and workouts."
              busy={log.isFetching}
              controls={
                <Segmented
                  label="Group sets by"
                  value={by}
                  onChange={setBy}
                  options={[
                    { value: 'muscle', label: 'Muscle' },
                    { value: 'exercise', label: 'Exercise' },
                    { value: 'plan', label: 'Plan' },
                  ]}
                />
              }
              table={
                <DataTable
                  caption={`Completed work by ${BREAKDOWN_LABEL[by]}`}
                  rows={groups}
                  rowKey={(g) => g.key}
                  defaultSort={{ key: 'sets', direction: 'desc' }}
                  columns={[
                    {
                      key: 'label',
                      header: by === 'muscle' ? 'Muscle' : by === 'exercise' ? 'Exercise' : 'Plan',
                      sortValue: (g) => g.label,
                      cell: (g) => g.label,
                    },
                    { key: 'sets', header: 'Sets done', numeric: true, sortValue: (g) => g.sets, cell: (g) => formatNumber(g.sets, 0) },
                    { key: 'reps', header: 'Reps', numeric: true, sortValue: (g) => g.reps, cell: (g) => formatNumber(g.reps, 0) },
                    { key: 'volume', header: 'Volume (kg)', numeric: true, sortValue: (g) => g.volumeKg, cell: (g) => formatNumber(g.volumeKg, 1) },
                    { key: 'workouts', header: 'Workouts', numeric: true, sortValue: (g) => g.workouts, cell: (g) => formatNumber(g.workouts, 0) },
                  ]}
                />
              }
            >
              <BarList
                label={`Completed sets by ${BREAKDOWN_LABEL[by]}`}
                formatValue={(v) => plural(v, 'set')}
                items={groups.map((g) => ({
                  key: g.key,
                  label: g.label,
                  value: g.sets,
                  detail: `${plural(g.reps, 'rep')}, ${formatKg(g.volumeKg, 0)} volume, ${plural(g.workouts, 'workout')}`,
                }))}
              />
            </ChartFrame>

            <RecordsTable records={records} />
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[14px] text-ink-2">
        {label}
        {note && <span className="block text-[13px]">{note}</span>}
      </dt>
      {/* Proportional figures: a standalone number reads tighter than tabular digits. */}
      <dd className="text-[34px] leading-none font-bold [font-stretch:72%]">{value}</dd>
    </div>
  );
}
