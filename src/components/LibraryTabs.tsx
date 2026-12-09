import { NavLink } from 'react-router';
import { cx } from '@/lib/cx';

/** Plans are built from exercises, so the two pages share one place in the app. */
export function LibraryTabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    cx(
      '-mb-px inline-flex h-11 items-center border-b-[3px] px-1 text-[16px] font-semibold',
      isActive ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink',
    );
  return (
    <nav aria-label="Library" className="mb-6 flex gap-6 border-b border-line">
      <NavLink to="/plans" end className={tab}>
        Plans
      </NavLink>
      <NavLink to="/exercises" className={tab}>
        Exercises
      </NavLink>
    </nav>
  );
}
