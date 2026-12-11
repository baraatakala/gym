import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useFormatters } from '@/data/settings';
import { MEASURES, trendText, type ExerciseTrend } from '@/lib/exerciseTrends';
import { plural } from '@/lib/format';
import { cx } from '@/lib/cx';
import { DASH } from './shared';

/**
 * Every exercise done in the range, the most trained first: the number it is measured by, its value in the latest
 * workout and the change since the first. Each opens the exercise's page, with its chart, records and workouts.
 */
export function ExerciseTrendList({ trends, busy }: { trends: ExerciseTrend[]; busy: boolean }) {
  const fmt = useFormatters();
  return (
    <section aria-labelledby="exercise-trends-title" className="min-w-0">
      <h2 id="exercise-trends-title" className="text-[22px] leading-tight font-bold [font-stretch:80%]">
        Exercises
      </h2>
      <p className="mt-0.5 mb-3 text-[14px] text-ink-2">
        The latest result of each exercise in this range, and the change since its first workout here. Open one for its chart, records and workouts.
      </p>
      <ul className={cx('divide-y divide-line border-y border-line transition-opacity', busy && 'opacity-60')} aria-busy={busy || undefined}>
        {trends.map((t) => {
          const measure = MEASURES[t.measure];
          return (
            <li key={t.record.exerciseId}>
              <Link to={`/exercises/${t.record.exerciseId}`} className="group flex min-h-11 items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold underline decoration-transparent underline-offset-4 group-hover:decoration-ink">
                    {t.record.name}
                  </span>
                  <span className="block text-[14px] text-ink-2">
                    {measure.label}, {plural(t.record.sessions, 'workout')}, last {fmt.calendarShort(t.record.lastDate)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="num block text-[18px]">{t.latest ? measure.format(t.latest.value) : DASH}</span>
                  <span className="block text-[13px] text-ink-2">{trendText(t)}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
