import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { useSetLog } from '@/data/analytics';
import { usePlans } from '@/data/plans';
import { useFormatters } from '@/data/settings';
import type { Dataset } from '@/data/bodyWeight';
import {
  breakdown,
  exerciseHistory,
  personalRecords,
  periodSeries,
  summarize,
  type BreakdownBy,
  type ExerciseRecord,
  type ExerciseSession,
  type PeriodPoint,
} from '@/lib/analytics';
import { addDays, dateInZone, RANGE_PRESETS, type Grain, type ISODate } from '@/lib/dates';
import { formatKg, formatNumber, formatSet, plural } from '@/lib/format';
import { describeRange, resolveRange, type RangeState } from '@/lib/range';
import { createReport, pdfFileName } from '@/lib/pdf';
import { errorMessage } from '@/lib/errors';
import { useToday } from '@/hooks/useToday';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { Segmented, SelectField } from '@/components/ui/fields';
import { toast } from '@/components/ui/toastStore';
import { RangeFilter } from '@/components/RangeFilter';
import { FilterBar } from '@/components/FilterBar';
import { DataTable, type Column as TableColumn } from '@/components/DataTable';
import { ChartFrame } from '@/components/charts/ChartFrame';
import { ColumnChart } from '@/components/charts/ColumnChart';
import { LineChart, type LineSeries } from '@/components/charts/LineChart';
import { BarList } from '@/components/charts/BarList';

type Counted = 'closed' | 'completed';
type Metric = 'volume' | 'sets' | 'workouts';

const METRICS: Record<Metric, { label: string; value: (p: PeriodPoint) => number; format: (v: number) => string; unit: string }> = {
  volume: { label: 'Volume', value: (p) => p.volumeKg, format: (v) => formatKg(v, 0), unit: 'kg' },
  sets: { label: 'Sets done', value: (p) => p.sets, format: (v) => plural(v, 'set'), unit: 'sets' },
  workouts: { label: 'Workouts', value: (p) => p.workouts, format: (v) => plural(v, 'workout'), unit: 'workouts' },
};

const BREAKDOWN_LABEL: Record<BreakdownBy, string> = { muscle: 'muscle', exercise: 'exercise', plan: 'plan' };

const dash = '–';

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
      const report = await createReport({
        title: 'Progress report',
        subtitle: filtersText(),
        generatedAt: fmt.dateTime(Date.now()),
        demo: dataset === 'demo',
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
          r.heaviest ? `${formatSet(r.heaviest.weightKg, r.heaviest.reps, r.isBodyweight)}\n${fmt.calendar(r.heaviest.date)}` : dash,
          r.bestE1rm ? `${formatKg(r.bestE1rm.e1rmKg, 1)}\n${fmt.calendar(r.bestE1rm.date)}` : dash,
          r.mostReps ? `${formatSet(r.mostReps.weightKg, r.mostReps.reps, r.isBodyweight)}\n${fmt.calendar(r.mostReps.date)}` : dash,
          r.bestSessionVolume ? `${formatKg(r.bestSessionVolume.volumeKg, 0)}\n${fmt.calendar(r.bestSessionVolume.date)}` : dash,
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
            h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, selected.isBodyweight) : dash,
            h.bestE1rmKg !== null ? formatNumber(h.bestE1rmKg, 1) : dash,
            h.maxReps,
            h.volumeKg !== null ? formatNumber(h.volumeKg, 1) : dash,
          ]),
          { numeric: [1, 2, 3, 4, 5] },
        );
      }
      report.save(pdfFileName('progress', today));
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
          <dl className="mb-10 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Workouts" value={formatNumber(summary.workouts, 0)} />
            <Stat
              label="Sets done"
              value={formatNumber(summary.completedSets, 0)}
              note={summary.skippedSets ? `${formatNumber(summary.skippedSets, 0)} skipped` : undefined}
            />
            <Stat label="Reps" value={formatNumber(summary.reps, 0)} />
            <Stat label="Volume" value={formatKg(summary.volumeKg, 0)} />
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

function ExerciseProgress({
  records,
  selected,
  history,
  busy,
  onSelect,
}: {
  records: ExerciseRecord[];
  selected: ExerciseRecord;
  history: ExerciseSession[];
  busy: boolean;
  onSelect: (id: number) => void;
}) {
  const fmt = useFormatters();
  const bodyweight = selected.isBodyweight;
  const points = history.map((h) => ({ x: Date.parse(h.startedAt), title: fmt.dayYear(h.startedAt) }));
  const spanDays = points.length > 1 ? (points[points.length - 1]!.x - points[0]!.x) / 86_400_000 : 0;
  const tickLabel = (ms: number) => {
    const date = dateInZone(ms, fmt.timeZone);
    return spanDays > 300 ? fmt.monthShort(date) : fmt.calendarShort(date);
  };
  const series: LineSeries[] = bodyweight
    ? [{ key: 'reps', name: 'Most reps in a set', color: 'var(--series-1)', values: history.map((h) => h.maxReps) }]
    : [
        { key: 'e1rm', name: 'Best est. 1RM', color: 'var(--series-1)', values: history.map((h) => h.bestE1rmKg) },
        { key: 'top', name: 'Heaviest set', color: 'var(--series-2)', values: history.map((h) => h.topWeightKg) },
      ];

  return (
    <ChartFrame
      title={`${selected.name} over time`}
      description={
        bodyweight
          ? 'Most reps in one set, per workout. Bodyweight exercises have no 1RM estimate.'
          : 'Per workout: the best estimated 1RM (Epley, sets of 1 to 12 reps) and the heaviest set.'
      }
      busy={busy}
      controls={
        <SelectField label="Exercise" value={selected.exerciseId} onChange={(e) => onSelect(Number(e.target.value))} fieldClassName="w-72 max-w-full">
          {records.map((r) => (
            <option key={r.exerciseId} value={r.exerciseId}>
              {r.name} ({plural(r.sessions, 'workout')})
            </option>
          ))}
        </SelectField>
      }
      table={
        <DataTable
          caption={`${selected.name}, workout by workout`}
          rows={history}
          rowKey={(h) => h.sessionId}
          defaultSort={{ key: 'date', direction: 'desc' }}
          columns={[
            { key: 'date', header: 'Date', sortValue: (h) => h.startedAt, cell: (h) => fmt.calendar(h.date) },
            { key: 'sets', header: 'Sets', numeric: true, sortValue: (h) => h.sets, cell: (h) => h.sets },
            {
              key: 'top',
              header: 'Heaviest set',
              numeric: true,
              sortValue: (h) => h.topWeightKg,
              cell: (h) => (h.topWeightKg !== null && h.repsAtTopWeight !== null ? formatSet(h.topWeightKg, h.repsAtTopWeight, bodyweight) : dash),
            },
            {
              key: 'e1rm',
              header: 'Best est. 1RM',
              numeric: true,
              sortValue: (h) => h.bestE1rmKg,
              cell: (h) => (h.bestE1rmKg !== null ? formatKg(h.bestE1rmKg, 1) : dash),
            },
            { key: 'reps', header: 'Most reps', numeric: true, sortValue: (h) => h.maxReps, cell: (h) => h.maxReps },
            {
              key: 'volume',
              header: 'Volume',
              numeric: true,
              sortValue: (h) => h.volumeKg,
              cell: (h) => (h.volumeKg !== null ? formatKg(h.volumeKg, 0) : dash),
            },
          ]}
        />
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <LineChart
          label={`${selected.name}: ${series.map((s) => s.name.toLowerCase()).join(' and ')} per workout`}
          points={points}
          series={series}
          formatValue={(v) => (bodyweight ? plural(v, 'rep') : formatKg(v, 1))}
          formatTick={tickLabel}
          zeroBased={bodyweight}
        />
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-4 lg:grid-cols-1">
          <RecordFact
            label="Heaviest set"
            value={selected.heaviest ? formatSet(selected.heaviest.weightKg, selected.heaviest.reps, bodyweight) : null}
            date={selected.heaviest?.date}
          />
          {!bodyweight && (
            <RecordFact label="Best est. 1RM" value={selected.bestE1rm ? formatKg(selected.bestE1rm.e1rmKg, 1) : null} date={selected.bestE1rm?.date} />
          )}
          <RecordFact
            label="Most reps"
            value={selected.mostReps ? formatSet(selected.mostReps.weightKg, selected.mostReps.reps, bodyweight) : null}
            date={selected.mostReps?.date}
          />
          {!bodyweight && (
            <RecordFact
              label="Best workout volume"
              value={selected.bestSessionVolume ? formatKg(selected.bestSessionVolume.volumeKg, 0) : null}
              date={selected.bestSessionVolume?.date}
            />
          )}
        </dl>
      </div>
    </ChartFrame>
  );
}

function RecordFact({ label, value, date }: { label: string; value: string | null; date?: ISODate }) {
  const fmt = useFormatters();
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="text-[14px] text-ink-2">
        {label}
        {date && <span className="block text-[13px]">{fmt.calendar(date)}</span>}
      </dt>
      <dd className="text-[22px] leading-tight font-bold [font-stretch:76%]">{value ?? <span className="text-ink-3">None yet</span>}</dd>
    </div>
  );
}

function RecordsTable({ records }: { records: ExerciseRecord[] }) {
  const fmt = useFormatters();
  const columns: Array<TableColumn<ExerciseRecord>> = [
    {
      key: 'name',
      header: 'Exercise',
      sortValue: (r) => r.name,
      cell: (r) => (
        <>
          <span className="font-semibold">{r.name}</span>
          <span className="block text-[13px] text-ink-2">{r.muscle}</span>
        </>
      ),
    },
    {
      key: 'heaviest',
      header: 'Heaviest set',
      numeric: true,
      sortValue: (r) => r.heaviest?.weightKg ?? null,
      cell: (r) => <RecordCell value={r.heaviest ? formatSet(r.heaviest.weightKg, r.heaviest.reps, r.isBodyweight) : null} date={r.heaviest?.date} />,
    },
    {
      key: 'e1rm',
      header: 'Best est. 1RM',
      numeric: true,
      sortValue: (r) => r.bestE1rm?.e1rmKg ?? null,
      cell: (r) => <RecordCell value={r.bestE1rm ? formatKg(r.bestE1rm.e1rmKg, 1) : null} date={r.bestE1rm?.date} />,
    },
    {
      key: 'reps',
      header: 'Most reps',
      numeric: true,
      sortValue: (r) => r.mostReps?.reps ?? null,
      cell: (r) => <RecordCell value={r.mostReps ? formatSet(r.mostReps.weightKg, r.mostReps.reps, r.isBodyweight) : null} date={r.mostReps?.date} />,
    },
    {
      key: 'volume',
      header: 'Best workout volume',
      numeric: true,
      sortValue: (r) => r.bestSessionVolume?.volumeKg ?? null,
      cell: (r) => <RecordCell value={r.bestSessionVolume ? formatKg(r.bestSessionVolume.volumeKg, 0) : null} date={r.bestSessionVolume?.date} />,
    },
    { key: 'sessions', header: 'Workouts', numeric: true, sortValue: (r) => r.sessions, cell: (r) => r.sessions },
    { key: 'last', header: 'Last done', numeric: true, sortValue: (r) => r.lastDate, cell: (r) => fmt.calendar(r.lastDate) },
  ];
  return (
    <section aria-labelledby="records-title">
      <h2 id="records-title" className="text-[22px] leading-tight font-bold [font-stretch:80%]">
        Personal records
      </h2>
      <p className="mt-0.5 mb-3 text-[14px] text-ink-2">The best results within the filters above. Select a column heading to sort.</p>
      <DataTable
        caption="Personal records per exercise"
        rows={records}
        rowKey={(r) => r.exerciseId}
        columns={columns}
        defaultSort={{ key: 'name', direction: 'asc' }}
        minWidth="min-w-[46rem]"
        stickyFirstColumn
      />
    </section>
  );
}

function RecordCell({ value, date }: { value: string | null; date?: ISODate }) {
  const fmt = useFormatters();
  if (value === null) return <span className="text-ink-3">{dash}</span>;
  return (
    <>
      {value}
      {date && <span className="block text-[13px] font-normal text-ink-2 [font-variant-numeric:normal]">{fmt.calendar(date)}</span>}
    </>
  );
}
