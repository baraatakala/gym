import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ChevronLeft, Ellipsis, Pencil } from 'lucide-react';
import { useExerciseLog } from '@/data/analytics';
import { useExercises } from '@/data/exercises';
import { usePlanItems, usePlans } from '@/data/plans';
import { useFormatters } from '@/data/settings';
import type { CatalogExercise } from '@/data/types';
import { exerciseHistory, personalRecords, type SetRow } from '@/lib/analytics';
import { changePercent, changeText, exerciseTrends, exerciseWorkouts, MEASURES } from '@/lib/exerciseTrends';
import { formatDistance, formatDuration, planItemDetail, plural } from '@/lib/format';
import { EXERCISE_KIND } from '@/lib/labels';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { EmptyState, ErrorState, PageLoader, Spinner } from '@/components/ui/feedback';
import { SectionTitle } from '@/components/ui/PageHeader';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ExerciseChart } from './ExerciseChart';
import { ExerciseDialog } from './ExerciseDialog';
import { ExerciseMenu } from './ExerciseMenu';

/** One exercise: what it is, how it has gone over time, its records, each workout with it and the plans it is in. */
export function ExercisePage() {
  const id = Number(useParams().id);
  if (!Number.isInteger(id) || id <= 0) return <NotFoundPage />;
  return <ExerciseScreen key={id} id={id} />;
}

function ExerciseScreen({ id }: { id: number }) {
  const catalog = useExercises();
  if (catalog.isPending) return <PageLoader label="Loading exercise" />;
  if (catalog.isError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      </div>
    );
  }
  const exercise = catalog.data.find((e) => e.id === id);
  if (!exercise) return <NotFoundPage title="Exercise not found" />;
  const muscles = [...new Set(catalog.data.map((e) => e.primaryMuscle).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return <ExerciseDetail exercise={exercise} muscles={muscles} />;
}

function ExerciseDetail({ exercise, muscles }: { exercise: CatalogExercise; muscles: string[] }) {
  const navigate = useNavigate();
  // Your own records only: the demo sample never shows here.
  const log = useExerciseLog(exercise.id);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-10">
      <ButtonLink to="/exercises" variant="ghost" className="-ml-3 mb-2" icon={<ChevronLeft className="size-5" aria-hidden />}>
        Exercises
      </ButtonLink>
      <header className="mb-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{EXERCISE_KIND[exercise.kind].label}</Badge>
          {exercise.isBodyweight && <Badge>Bodyweight</Badge>}
          {!exercise.isActive && <Badge tone="outline">Archived</Badge>}
        </div>
        <h1 className="display mt-3 text-[40px] sm:text-[52px]">{exercise.name}</h1>
        <p className="mt-2 text-[16px] text-ink-2">{[exercise.primaryMuscle, exercise.equipment].filter(Boolean).join(', ')}</p>
        {exercise.notes && <p className="mt-3 max-w-prose text-[15px] whitespace-pre-wrap">{exercise.notes}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon={<Pencil className="size-5" aria-hidden />} onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button icon={<Ellipsis className="size-5" aria-hidden />} onClick={() => setMenu(true)}>
            More
          </Button>
        </div>
      </header>

      {log.isPending ? (
        <Spinner label="Loading results" />
      ) : log.isError ? (
        <ErrorState error={log.error} onRetry={() => log.refetch()} />
      ) : (
        <Results exercise={exercise} rows={log.data} busy={log.isFetching} />
      )}

      <PlansWith exercise={exercise} />

      {editing && <ExerciseDialog exercise={exercise} muscles={muscles} onClose={() => setEditing(false)} />}
      <ExerciseMenu exercise={exercise} open={menu} onClose={() => setMenu(false)} onDeleted={() => navigate('/exercises', { replace: true })} />
    </div>
  );
}

const FIRST_WORKOUTS = 10;

function Results({ exercise, rows, busy }: { exercise: CatalogExercise; rows: SetRow[]; busy: boolean }) {
  const fmt = useFormatters();
  const [showAll, setShowAll] = useState(false);
  const record = personalRecords(rows).find((r) => r.exerciseId === exercise.id);
  if (!record) {
    return (
      <EmptyState title="Not done yet">
        Its results show here once a set of it is done in a workout that is finished. Add it to a plan, or to a workout as you go.
      </EmptyState>
    );
  }
  const history = exerciseHistory(rows, exercise.id);
  const trend = exerciseTrends(rows).find((t) => t.record.exerciseId === exercise.id);
  const workouts = exerciseWorkouts(rows, exercise.id);
  const shown = showAll ? workouts : workouts.slice(0, FIRST_WORKOUTS);
  const totalSeconds = rows.reduce((t, r) => t + (r.durationSeconds ?? 0), 0);
  const totalKm = rows.reduce((t, r) => t + (r.distanceKm ?? 0), 0);
  const change = trend && changeText(trend);
  const percent = trend && changePercent(trend);

  return (
    <>
      <p className="mb-2 text-[16px]">
        {plural(record.sessions, 'workout')}
        {/* A block of cardio is time, not a set (UI-28). */}
        {exercise.kind === 'cardio'
          ? `, ${formatDuration(totalSeconds)} in all${totalKm > 0 ? `, ${formatDistance(Math.round(totalKm * 100) / 100)}` : ''}`
          : `, ${plural(record.completedSets, 'set')} done`}
        . Last done {fmt.calendar(record.lastDate)}.
      </p>
      {trend?.latest && (
        <p className="mb-8 text-[16px]">
          <span className="font-semibold">{MEASURES[trend.measure].label}</span>: {MEASURES[trend.measure].format(trend.latest.value)} in the latest workout
          {change && trend.first ? `, ${change.toLowerCase()} since ${fmt.calendar(trend.first.date)}${percent ? ` (${percent})` : ''}` : ''}.
        </p>
      )}

      <ExerciseChart selected={record} history={history} busy={busy} />

      <section aria-labelledby="workouts-title" className="mt-12">
        <SectionTitle id="workouts-title" aside={plural(workouts.length, 'workout')}>
          Workouts
        </SectionTitle>
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((w) => (
            <li key={w.sessionId}>
              <Link
                to={`/history/${w.sessionId}`}
                className="group flex min-h-11 flex-col gap-0.5 py-3 sm:flex-row sm:items-baseline sm:gap-4"
                aria-label={`${w.title}, ${fmt.dayYear(w.startedAt)}: ${w.sets.join(', ')}`}
              >
                <span className="shrink-0 text-[15px] font-semibold underline decoration-transparent underline-offset-4 group-hover:decoration-ink sm:w-44">
                  {fmt.dayYear(w.startedAt)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="num block text-[16px]">{w.sets.join(', ')}</span>
                  <span className="block text-[14px] text-ink-2">{w.title}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {!showAll && workouts.length > FIRST_WORKOUTS && (
          <Button className="mt-3" onClick={() => setShowAll(true)}>
            Show all {workouts.length}
          </Button>
        )}
      </section>
    </>
  );
}

function PlansWith({ exercise }: { exercise: CatalogExercise }) {
  const items = usePlanItems();
  const plans = usePlans();
  const byId = new Map((plans.data ?? []).map((p) => [p.id, p]));
  const mine = (items.data ?? []).filter((i) => i.exercise.id === exercise.id);

  return (
    <section aria-labelledby="plans-title" className="mt-12">
      <SectionTitle id="plans-title">In plans</SectionTitle>
      {items.isPending || plans.isPending ? (
        <Spinner />
      ) : items.isError || plans.isError ? (
        <ErrorState error={items.error ?? plans.error} onRetry={() => void Promise.all([items.refetch(), plans.refetch()])} />
      ) : mine.length === 0 ? (
        <p className="text-[15px] text-ink-2">Not in any plan.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {mine.map((item) => {
            const plan = byId.get(item.planId);
            return (
              <li key={item.planId}>
                <Link to={`/plans/${item.planId}`} className="group flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 py-3">
                  <span className="font-semibold underline decoration-transparent underline-offset-4 group-hover:decoration-ink">{plan?.name ?? 'Plan'}</span>
                  <span className="text-[14px] text-ink-2">
                    {planItemDetail(item)}
                    {plan && !plan.isActive && ', archived plan'}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
