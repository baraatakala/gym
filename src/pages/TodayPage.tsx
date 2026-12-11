import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { History, Play } from 'lucide-react';
import { useActiveSession, useRecentSessions, useStartWorkout } from '@/data/workouts';
import { usePlanItems, usePlans } from '@/data/plans';
import { useSetLog } from '@/data/analytics';
import { useAddWeight, useBodyWeights } from '@/data/bodyWeight';
import { useFormatters, useSettings } from '@/data/settings';
import type { BodyWeightEntry, PlanSummary, SessionSummary } from '@/data/types';
import { summarize } from '@/lib/analytics';
import { periodStart } from '@/lib/dates';
import { formatClock, formatDistance, formatDuration, formatKg, formatNumber, planContents, plural } from '@/lib/format';
import { planRotation } from '@/lib/planOrder';
import { expiryReasonText } from '@/lib/labels';
import { liveActiveSeconds, secondsUntilExpiry } from '@/lib/workoutClock';
import { useNow } from '@/hooks/useNow';
import { useToday } from '@/hooks/useToday';
import { DEMO_FLAG_KEY, useLocalFlag } from '@/hooks/useLocalStorage';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/feedback';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { SessionRow } from '@/components/SessionRow';
import { PlanExerciseList } from '@/components/PlanExerciseList';
import { StartEmptyWorkout } from '@/components/StartEmptyWorkout';
import { toast } from '@/lib/toast';
import { controlClass } from '@/components/ui/fields';
import { validateWeight } from '@/lib/weightInput';
import { cx } from '@/lib/cx';

export function TodayPage() {
  const fmt = useFormatters();
  const today = useToday();
  const active = useActiveSession();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-2 sm:px-6 lg:px-10 lg:pt-10">
      <PageHeader title="Today" lead={fmt.calendar(today)} />
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-12">
          {active.isPending ? (
            <Spinner />
          ) : active.isError ? (
            <ErrorState error={active.error} onRetry={() => active.refetch()} />
          ) : active.data ? (
            <ActiveWorkoutPanel session={active.data} />
          ) : (
            <StartSection />
          )}
          <RecentSection />
        </div>
        <div className="flex flex-col gap-12">
          <ThisWeek />
          <BodyWeightQuick />
        </div>
      </div>
    </div>
  );
}

function ActiveWorkoutPanel({ session }: { session: SessionSummary }) {
  const now = useNow();
  const fmt = useFormatters();
  const { data: settings } = useSettings();
  const remaining = secondsUntilExpiry(session, now);
  // A run is not a set (UI-28): the cardio has its own count.
  const sets = session.completedSets + session.skippedSets + session.remainingSets;
  const cardio = session.completedCardio + session.skippedCardio + session.remainingCardio;
  return (
    <section aria-labelledby="active-title" className="rounded-2xl border-2 border-now bg-now-soft p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="active-title" className="text-[15px] font-semibold text-ink-2">
          Workout in progress
        </h2>
        {session.status === 'paused' && <Badge tone="warn">Paused</Badge>}
      </div>
      <p className="mt-1 text-[26px] font-bold [font-stretch:80%]">{session.title}</p>
      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-2">
        <p>
          <span className="num block text-[56px] leading-none">{formatClock(liveActiveSeconds(session, now))}</span>
          <span className="text-[14px] text-ink-2">active time</span>
        </p>
        {(sets > 0 || cardio === 0) && (
          <p>
            <span className="num block text-[32px] leading-none">
              {session.completedSets}
              <span className="text-ink-2"> / {sets}</span>
            </span>
            <span className="text-[14px] text-ink-2">sets done</span>
          </p>
        )}
        {cardio > 0 && (
          <p>
            <span className="num block text-[32px] leading-none">
              {session.completedCardio}
              <span className="text-ink-2"> / {cardio}</span>
            </span>
            <span className="text-[14px] text-ink-2">cardio done</span>
          </p>
        )}
      </div>
      {session.expiresAt && session.expiryReason && settings && remaining !== null && (
        <p className={cx('mt-4 text-[15px]', remaining < 600 ? 'font-semibold text-warn' : 'text-ink-2')}>
          Ends on its own at {fmt.time(session.expiresAt)} ({expiryReasonText(session.expiryReason, settings)}).
        </p>
      )}
      <ButtonLink to={`/workout/${session.id}`} variant="primary" size="lg" className="mt-5 w-full sm:w-auto">
        Return to workout
      </ButtonLink>
    </section>
  );
}

/** Plans in rotation: the one done longest ago is up next, with its exercises; the others below it. */
function StartSection() {
  const plans = usePlans();
  const items = usePlanItems();
  const start = useStartWorkout();
  const navigate = useNavigate();
  const fmt = useFormatters();
  const [next, ...others] = planRotation(plans.data ?? []);
  const startPlan = (plan: PlanSummary) => start.mutate({ planId: plan.id }, { onSuccess: (id) => navigate(`/workout/${id}`) });
  const starting = (plan: PlanSummary) => start.isPending && start.variables !== undefined && 'planId' in start.variables && start.variables.planId === plan.id;
  const lastDone = (plan: PlanSummary) =>
    plan.lastStartedAt ? `Last done ${fmt.dayYear(plan.lastStartedAt)}, ${plural(plan.sessionCount, 'time')} in all` : 'Not done yet';

  return (
    <section aria-labelledby="start-title">
      <SectionTitle id="start-title" aside={next && others.length > 0 ? 'The plan done longest ago' : undefined}>
        {next ? 'Up next' : 'Start a workout'}
      </SectionTitle>
      {plans.isPending ? (
        <Spinner />
      ) : plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => plans.refetch()} />
      ) : !next ? (
        <EmptyState
          title="No plans yet"
          action={
            <ButtonLink to="/plans/new" variant="primary">
              Create a plan
            </ButtonLink>
          }
        >
          A plan lists the exercises and how many sets of each. Starting it creates the workout for you.
        </EmptyState>
      ) : (
        <>
          <div className="rounded-2xl border border-line-strong p-5 sm:p-6">
            <p className="text-[26px] leading-tight font-bold [font-stretch:80%]">{next.name}</p>
            <p className="mt-1 text-[15px] text-ink-2">
              {planContents(next)}. {lastDone(next)}.
            </p>
            {items.data && <PlanExerciseList className="mt-4" items={items.data.filter((i) => i.planId === next.id)} />}
            <Button
              variant="primary"
              size="lg"
              className="mt-5 w-full sm:w-auto"
              icon={<Play className="size-5" aria-hidden />}
              loading={starting(next)}
              disabled={start.isPending || next.exerciseCount === 0}
              onClick={() => startPlan(next)}
            >
              Start {next.name}
            </Button>
          </div>
          {others.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-y border-line" aria-label="Other plans">
              {others.map((plan) => (
                <li key={plan.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold [font-stretch:85%]">{plan.name}</p>
                    <p className="text-[14px] text-ink-2">{planContents(plan)}</p>
                    <p className="text-[14px] text-ink-2">{lastDone(plan)}</p>
                  </div>
                  <Button
                    icon={<Play className="size-4" aria-hidden />}
                    loading={starting(plan)}
                    disabled={start.isPending || plan.exerciseCount === 0}
                    onClick={() => startPlan(plan)}
                    aria-label={`Start ${plan.name}`}
                  >
                    Start
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <StartEmptyWorkout disabled={start.isPending} />
        <ButtonLink to="/history/log" icon={<History className="size-5" aria-hidden />}>
          Log a past workout
        </ButtonLink>
      </div>
    </section>
  );
}

function RecentSection() {
  const [showDemo] = useLocalFlag(DEMO_FLAG_KEY);
  const recent = useRecentSessions(5, showDemo);
  return (
    <section aria-labelledby="recent-title">
      <SectionTitle
        id="recent-title"
        aside={
          <Link to="/history" className="font-semibold text-ink underline-offset-4 hover:underline">
            All history
          </Link>
        }
      >
        Recent workouts
      </SectionTitle>
      {recent.isPending ? (
        <Spinner />
      ) : recent.isError ? (
        <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
      ) : recent.data.length === 0 ? (
        <EmptyState title="No finished workouts yet">Finished workouts appear here with their sets and volume.</EmptyState>
      ) : (
        <ul className="-mx-2 sm:-mx-3">
          {recent.data.map((s) => (
            <SessionRow key={s.id} session={s} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ThisWeek() {
  const today = useToday();
  const fmt = useFormatters();
  const weekStart = periodStart(today, 'week');
  const log = useSetLog({ from: weekStart, to: today, sessionStatuses: ['completed', 'expired'], planId: null, dataset: 'real' });
  const s = log.data ? summarize(log.data) : null;
  return (
    <section aria-labelledby="week-title">
      <SectionTitle id="week-title" aside={`Since ${fmt.calendarShort(weekStart)}`}>
        This week
      </SectionTitle>
      {log.isError ? (
        <ErrorState error={log.error} onRetry={() => log.refetch()} />
      ) : !s ? (
        <Spinner />
      ) : (
        <dl className={cx('grid gap-4 border-y border-line py-4', s.cardioSeconds > 0 ? 'grid-cols-2' : 'grid-cols-3')}>
          <Stat label="Workouts" value={formatNumber(s.workouts, 0)} />
          <Stat label="Sets done" value={formatNumber(s.completedSets, 0)} />
          <Stat label="Volume, kg" value={formatNumber(s.volumeKg, 0)} />
          {s.cardioSeconds > 0 && <Stat label="Cardio" value={formatDuration(s.cardioSeconds)} />}
        </dl>
      )}
      <p className="mt-2 text-[13px] text-ink-2">
        From finished workouts. Cardio counts by its time, not as sets; volume counts loaded exercises only.
        {s && s.distanceKm > 0 && ` Distance: ${formatDistance(s.distanceKm)}.`}
        {s && s.timedSeconds > s.cardioSeconds && ` Timed holds: ${formatDuration(s.timedSeconds - s.cardioSeconds)}.`}
      </p>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="text-[30px] leading-tight font-bold [font-stretch:74%]">{value}</dd>
    </div>
  );
}

/** Change from the oldest reading in the 30 days before the latest one; null when there is nothing to compare. */
function recentChange(readings: readonly BodyWeightEntry[] | undefined): { deltaKg: number; since: string } | null {
  const latest = readings?.[0];
  if (!readings || !latest) return null;
  const from = new Date(latest.measuredAt).getTime() - 30 * 86_400_000;
  let base: BodyWeightEntry | undefined;
  // Newest first, so the last match is the oldest reading in the window.
  for (const r of readings) if (r !== latest && new Date(r.measuredAt).getTime() >= from) base = r;
  return base ? { deltaKg: Math.round((latest.weightKg - base.weightKg) * 100) / 100, since: base.measuredAt } : null;
}

function BodyWeightQuick() {
  const weights = useBodyWeights('real');
  const add = useAddWeight();
  const fmt = useFormatters();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const latest = weights.data?.[0];
  const change = recentChange(weights.data);

  function submit(event: FormEvent) {
    event.preventDefault();
    const measuredAt = new Date();
    const check = validateWeight(value, measuredAt, measuredAt.getTime());
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    add.mutate(
      { weightKg: check.weightKg, measuredAt: measuredAt.toISOString(), notes: '' },
      {
        onSuccess: () => {
          setValue('');
          toast.success(`Logged ${formatKg(check.weightKg)}.`);
        },
      },
    );
  }

  return (
    <section aria-labelledby="weight-title">
      <SectionTitle
        id="weight-title"
        aside={
          <Link to="/body-weight" className="font-semibold text-ink underline-offset-4 hover:underline">
            All readings
          </Link>
        }
      >
        Body weight
      </SectionTitle>
      {weights.isError ? (
        <ErrorState error={weights.error} onRetry={() => weights.refetch()} />
      ) : latest ? (
        <p className="mb-4">
          <span className="num text-[30px]">{formatKg(latest.weightKg)}</span>
          <span className="block text-[14px] text-ink-2">Latest, {fmt.dateTime(latest.measuredAt)}</span>
          {change && (
            <span className="block text-[14px] text-ink-2">
              {change.deltaKg === 0 ? 'No change' : `${change.deltaKg > 0 ? '+' : '−'}${formatKg(Math.abs(change.deltaKg), 1)}`} since {fmt.day(change.since)}
            </span>
          )}
        </p>
      ) : weights.isPending ? null : (
        <p className="mb-4 text-[15px] text-ink-2">No readings yet.</p>
      )}
      <form onSubmit={submit} className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="text-[14px] font-semibold">Today’s weight, kg</span>
          <input
            className={cx(controlClass, 'num h-11 text-[20px]')}
            inputMode="decimal"
            autoComplete="off"
            placeholder={latest ? formatNumber(latest.weightKg, 2) : '75.0'}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'quick-weight-error' : undefined}
          />
        </label>
        <Button type="submit" variant="primary" loading={add.isPending} disabled={value.trim() === ''}>
          Log
        </Button>
      </form>
      {error && (
        <p id="quick-weight-error" className="mt-1.5 text-[14px] text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
