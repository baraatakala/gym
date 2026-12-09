import { NavLink, Outlet, useLocation } from 'react-router';
import { ChartLine, ClipboardList, Dumbbell, History, House, Scale, Settings, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/cx';
import { useActiveSession } from '@/data/workouts';
import { useSettings } from '@/data/settings';
import { useAuth } from '@/auth/context';
import { SignOutButton, FullScreenLoader } from '@/auth/RequireOwner';
import { ErrorState } from './ui/feedback';
import { ActiveWorkoutBar } from './ActiveWorkoutBar';
import { PlateMark } from './PlateMark';

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV: readonly NavItem[] = [
  { to: '/', label: 'Today', icon: House, end: true },
  { to: '/plans', label: 'Plans', icon: ClipboardList },
  { to: '/history', label: 'History', icon: History },
  { to: '/progress', label: 'Progress', icon: ChartLine },
  { to: '/body-weight', label: 'Body weight', short: 'Weight', icon: Scale },
  { to: '/exercises', label: 'Exercises', icon: Dumbbell },
  { to: '/settings', label: 'Settings', icon: Settings },
];
/** Phones get the five places used most; Exercises sits under Plans, Settings in the top bar. */
const MOBILE_NAV = NAV.slice(0, 5);

export function AppShell() {
  const settings = useSettings();
  const active = useActiveSession();
  const { pathname } = useLocation();
  const inWorkout = pathname.startsWith('/workout/');

  if (settings.isPending) return <FullScreenLoader />;
  if (settings.isError) {
    return (
      <div className="mx-auto max-w-md px-5 py-16">
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      </div>
    );
  }

  const session = active.data;
  // Today shows the running workout as its own panel; the workout page is the workout.
  const showBar = session && pathname !== '/' && !pathname.startsWith(`/workout/${session.id}`);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Sidebar />
      <div className="flex min-h-dvh min-w-0 flex-col">
        {!inWorkout && <MobileTopBar />}
        {showBar && (
          <div className="sticky top-0 z-30 lg:static">
            <ActiveWorkoutBar session={session} />
          </div>
        )}
        <main className={cx('flex-1', inWorkout ? 'pb-10' : 'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-12')}>
          <Outlet />
        </main>
        {!inWorkout && <BottomNav />}
      </div>
    </div>
  );
}

function Sidebar() {
  const { session } = useAuth();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-4 py-6 lg:flex">
      <div className="mb-8 flex items-center gap-3 px-2">
        <PlateMark className="size-9" />
        <span className="text-[20px] font-extrabold [font-stretch:72%]">Gym Tracker</span>
      </div>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cx(
                'flex h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold transition-colors',
                isActive ? 'bg-ink text-on-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink',
              )
            }
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-2 border-t border-line px-2 pt-4">
        <p className="truncate text-[13px] text-ink-2" title={session?.user.email}>
          {session?.user.email}
        </p>
        <SignOutButton className="h-10" />
      </div>
    </aside>
  );
}

function MobileTopBar() {
  return (
    <div className="flex h-14 items-center justify-between px-4 lg:hidden">
      <div className="flex items-center gap-2.5">
        <PlateMark className="size-8" />
        <span className="text-[18px] font-extrabold [font-stretch:72%]">Gym Tracker</span>
      </div>
      <NavLink
        to="/settings"
        aria-label="Settings"
        className={({ isActive }) =>
          cx('inline-flex size-11 items-center justify-center rounded-[10px]', isActive ? 'bg-ink text-on-ink' : 'text-ink hover:bg-sunken')
        }
      >
        <Settings className="size-5" aria-hidden />
      </NavLink>
    </div>
  );
}

function BottomNav() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_NAV.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx('flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-semibold', isActive ? 'text-ink' : 'text-ink-3')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cx('flex h-7 w-12 items-center justify-center rounded-full', isActive && 'bg-ink text-on-ink')}>
                    <item.icon className="size-5" aria-hidden />
                  </span>
                  {item.short ?? item.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
