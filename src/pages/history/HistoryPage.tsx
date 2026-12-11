import { useMemo, useState } from 'react';
import { FileDown, History, Search } from 'lucide-react';
import { useSessions } from '@/data/workouts';
import { usePlans } from '@/data/plans';
import { useFormatters } from '@/data/settings';
import type { SessionStatus, SessionSummary } from '@/data/types';
import { sortBy } from '@/lib/analytics';
import { listTotals, notCountedNote, timedNote, type ListTotals } from '@/lib/historyTotals';
import { addDays, periodStart, RANGE_PRESETS, type ISODate } from '@/lib/dates';
import { formatClock, formatDistance, formatDuration, formatKg, formatNumber, plural } from '@/lib/format';
import { sessionStatusLabel } from '@/lib/labels';
import { describeRange, resolveRange, type RangeState } from '@/lib/range';
import { createReport, pdfFileName } from '@/lib/pdf';
import { errorMessage } from '@/lib/errors';
import { cx } from '@/lib/cx';
import { useToday } from '@/hooks/useToday';
import { useMinuteNow } from '@/hooks/useNow';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { controlClass, SelectField } from '@/components/ui/fields';
import { toast } from '@/lib/toast';
import { RangeFilter } from '@/components/RangeFilter';
import { FilterBar } from '@/components/FilterBar';
import { SessionRow } from '@/components/SessionRow';

type StatusFilter = 'all' | Extract<SessionStatus, 'completed' | 'expired' | 'cancelled'>;
type SortKey = 'newest' | 'oldest' | 'longest' | 'volume' | 'sets';
type GroupKey = 'month' | 'week' | 'none';

const CLOSED: Array<Extract<SessionStatus, 'completed' | 'expired' | 'cancelled'>> = ['completed', 'expired', 'cancelled'];

const SORTS: Record<SortKey, { label: string; key: (s: SessionSummary) => number | string; dir: 'asc' | 'desc' }> = {
  newest: { label: 'Newest first', key: (s) => s.startedAt, dir: 'desc' },
  oldest: { label: 'Oldest first', key: (s) => s.startedAt, dir: 'asc' },
  longest: { label: 'Longest first', key: (s) => s.activeSeconds, dir: 'desc' },
  volume: { label: 'Most volume first', key: (s) => s.volumeKg, dir: 'desc' },
  sets: { label: 'Most sets first', key: (s) => s.completedSets, dir: 'desc' },
};

export function HistoryPage() {
  const today = useToday();
  const now = useMinuteNow();
  const fmt = useFormatters();
  const plans = usePlans();
  const [showDemo] = useLocalFlag(DEMO_FLAG_KEY);
  const [range, setRange] = useState<RangeState>({ choice: '90d', customFrom: addDays(today, -29), customTo: today });
  const [status, setStatus] = useState<StatusFilter>('all');
  const [plan, setPlan] = useState('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [group, setGroup] = useState<GroupKey>('month');
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);

  const dates = resolveRange(range, today);
  const sessions = useSessions({
    from: dates.from,
    to: dates.to,
    statuses: status === 'all' ? CLOSED : [status],
    planId: plan === 'all' ? null : plan === 'none' ? 'none' : Number(plan),
    includeDemo: showDemo,
  });

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (sessions.data ?? []).filter((s) => !q || s.title.toLowerCase().includes(q) || (s.notes ?? '').toLowerCase().includes(q));
    return sortBy(rows, SORTS[sort].key, SORTS[sort].dir);
  }, [sessions.data, query, sort]);

  const groups = useMemo(() => groupSessions(visible, group, sort === 'oldest'), [visible, group, sort]);
  const totals = listTotals(visible);

  async function exportPdf() {
    setExporting(true);
    try {
      const rangeText = describeRange(range, dates, fmt.calendar, (p) => RANGE_PRESETS.find((x) => x.value === p)?.label ?? p);
      const filters = [
        rangeText,
        status === 'all' ? 'all closed workouts' : sessionStatusLabel(status).toLowerCase(),
        plan === 'all' ? 'all plans' : plan === 'none' ? 'without a plan' : (plans.data?.find((p) => String(p.id) === plan)?.name ?? 'one plan'),
        query.trim() ? `matching "${query.trim()}"` : null,
        showDemo ? 'demo records included' : null,
      ].filter(Boolean);
      const report = await createReport({
        title: 'Workout history',
        subtitle: filters.join(', '),
        generatedAt: fmt.dateTime(now),
        demo: visible.some((s) => s.isDemo),
      });
      const timed = visible.some((s) => s.timedSeconds > 0);
      report.facts([
        ['Workouts', formatNumber(totals.workouts, 0)],
        ['Sets done', formatNumber(totals.sets, 0)],
        ['Reps', formatNumber(totals.reps, 0)],
        ['Volume', formatKg(totals.volume, 0)],
        ...(totals.timedSeconds > 0 ? [['Timed and cardio', formatDuration(totals.timedSeconds)] as const] : []),
        ...(totals.distanceKm > 0 ? [['Distance', formatDistance(totals.distanceKm)] as const] : []),
      ]);
      report.paragraph(
        'Volume is weight × reps of completed sets of loaded exercises; bodyweight exercises add no volume.' +
          (totals.cancelled + totals.empty > 0 ? ' Cancelled workouts and workouts with no set done are listed but not counted in the totals.' : ''),
      );
      // Time and distance columns only when a listed workout has timed or cardio sets.
      report.table(
        ['Date', 'Time', 'Workout', 'Status', 'Active time', 'Sets done', 'Skipped', 'Reps', 'Volume (kg)', ...(timed ? ['Timed', 'Distance (km)'] : [])],
        visible.map((s) => [
          fmt.dayYear(s.startedAt),
          fmt.time(s.startedAt),
          s.isDemo ? `${s.title} (demo)` : s.title,
          sessionStatusLabel(s.status),
          formatDuration(s.activeSeconds),
          s.completedSets,
          s.skippedSets,
          s.totalReps,
          formatNumber(s.volumeKg, 1),
          ...(timed ? [s.timedSeconds > 0 ? formatClock(s.timedSeconds) : '', s.distanceKm > 0 ? formatNumber(s.distanceKm, 2) : ''] : []),
        ]),
        { numeric: timed ? [5, 6, 7, 8, 9, 10] : [5, 6, 7, 8] },
      );
      report.save(pdfFileName('history', today));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader
        title="History"
        actions={
          <>
            <ButtonLink to="/history/log" icon={<History className="size-5" aria-hidden />}>
              Log a past workout
            </ButtonLink>
            <Button icon={<FileDown className="size-5" aria-hidden />} onClick={exportPdf} loading={exporting} disabled={visible.length === 0}>
              Export PDF
            </Button>
          </>
        }
      />

      <FilterBar
        activeCount={(status !== 'all' ? 1 : 0) + (plan !== 'all' ? 1 : 0) + (sort !== 'newest' ? 1 : 0) + (group !== 'month' ? 1 : 0)}
        primary={
          <>
            <RangeFilter value={range} onChange={setRange} today={today} />
            <label className="relative flex min-w-48 flex-1 flex-col gap-1.5">
              <span className="text-[14px] font-semibold">Search</span>
              <Search className="pointer-events-none absolute bottom-3 left-3 size-5 text-ink-3" aria-hidden />
              <input
                type="search"
                className={cx(controlClass, 'h-11 pl-10')}
                placeholder="Name or notes"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </>
        }
        more={
          <>
            <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} fieldClassName="w-44">
              <option value="all">All</option>
              <option value="completed">Completed</option>
              <option value="expired">Ended by time limit</option>
              <option value="cancelled">Cancelled</option>
            </SelectField>
            <SelectField label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} fieldClassName="w-48">
              <option value="all">All plans</option>
              {plans.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="none">Without a plan</option>
            </SelectField>
            <SelectField label="Sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} fieldClassName="w-44">
              {Object.entries(SORTS).map(([value, s]) => (
                <option key={value} value={value}>
                  {s.label}
                </option>
              ))}
            </SelectField>
            <SelectField label="Group by" value={group} onChange={(e) => setGroup(e.target.value as GroupKey)} fieldClassName="w-36">
              <option value="month">Month</option>
              <option value="week">Week</option>
              <option value="none">No grouping</option>
            </SelectField>
          </>
        }
      />

      {sessions.isError ? (
        <ErrorState error={sessions.error} onRetry={() => sessions.refetch()} />
      ) : sessions.isPending ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <EmptyState title="No workouts match these filters">Try a longer date range or set Status to All.</EmptyState>
      ) : (
        <div className={cx('transition-opacity', sessions.isFetching && 'opacity-60')}>
          <p className="mb-4 text-[15px] text-ink-2">
            {plural(totals.workouts, 'workout')}, {plural(totals.sets, 'set')} done, {formatKg(totals.volume, 0)} volume
            {timedNote(totals)}
            {notCountedNote(totals)}
          </p>
          {groups.map((g) => (
            <section key={g.key} aria-label={g.key === 'all' ? 'Workouts' : g.label(fmt)} className="mb-8">
              {g.key !== 'all' && (
                <div className="sticky top-0 z-10 -mx-2 flex items-baseline justify-between gap-4 border-b border-line bg-page/95 px-2 py-2 backdrop-blur lg:top-0">
                  <h2 className="text-[18px] font-bold [font-stretch:82%]">{g.label(fmt)}</h2>
                  <p className="text-[14px] text-ink-2">
                    {plural(g.totals.workouts, 'workout')}, {plural(g.totals.sets, 'set')}, {formatKg(g.totals.volume, 0)}
                    {g.totals.distanceKm > 0 && `, ${formatDistance(g.totals.distanceKm)}`}
                  </p>
                </div>
              )}
              <ul className="-mx-2 sm:-mx-3">
                {g.items.map((s) => (
                  <SessionRow key={s.id} session={s} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

interface Group {
  key: string;
  label: (fmt: ReturnType<typeof useFormatters>) => string;
  items: SessionSummary[];
  totals: ListTotals;
}

/** Layers the list by calendar month or week (Dubai dates); items keep the chosen sort inside each group. */
function groupSessions(sessions: readonly SessionSummary[], by: GroupKey, oldestFirst: boolean): Group[] {
  if (by === 'none') return [{ key: 'all', label: () => '', items: [...sessions], totals: listTotals(sessions) }];
  const map = new Map<ISODate, SessionSummary[]>();
  for (const s of sessions) {
    const key = periodStart(s.startedOn, by);
    map.set(key, [...(map.get(key) ?? []), s]);
  }
  const keysInOrder = [...map.keys()].sort((a, b) => (oldestFirst ? a.localeCompare(b) : b.localeCompare(a)));
  return keysInOrder.map((key) => ({
    key,
    label: (fmt) => (by === 'month' ? fmt.monthYear(key) : `Week of ${fmt.calendar(key)}`),
    items: map.get(key)!,
    totals: listTotals(map.get(key)!),
  }));
}
