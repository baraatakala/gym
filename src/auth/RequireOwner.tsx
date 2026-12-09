import { useState, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { must } from '@/lib/errors';
import { toast } from '@/lib/toast';
import { keys } from '@/data/queryClient';
import { Button } from '@/components/ui/Button';
import { ErrorState, Spinner } from '@/components/ui/feedback';
import { signOut } from './actions';
import { useAuth } from './context';

function FullScreen({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 px-5 py-10">{children}</div>;
}

export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner />
    </div>
  );
}

/**
 * Every page except sign-in sits behind this guard: signed out → sign-in page;
 * signed in but not the registered owner → a dead end that explains why. The
 * database enforces the same rule with RLS; this only keeps the UI honest.
 */
export function RequireOwner() {
  const { status, session } = useAuth();
  const location = useLocation();
  const userId = session?.user.id ?? null;
  const owner = useQuery({
    queryKey: keys.owner(userId ?? 'none'),
    queryFn: async () => must(await supabase.rpc('is_tracker_owner')),
    enabled: userId !== null,
    staleTime: Infinity,
  });

  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'signed-out') return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  if (owner.isPending) return <FullScreenLoader />;
  if (owner.isError) {
    return (
      <FullScreen>
        <h1 className="display text-[40px]">Can’t open the tracker</h1>
        <ErrorState error={owner.error} onRetry={() => owner.refetch()} />
        <SignOutButton />
      </FullScreen>
    );
  }
  if (!owner.data) {
    return (
      <FullScreen>
        <h1 className="display text-[40px]">This account can’t open the tracker</h1>
        <p className="text-[16px] text-ink-2">
          The tracker belongs to one owner. You’re signed in as <strong className="text-ink">{session?.user.email ?? 'another user'}</strong>, which isn’t that
          account.
        </p>
        <SignOutButton />
      </FullScreen>
    );
  }
  return <Outlet />;
}

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      className={className}
      loading={pending}
      onClick={async () => {
        setPending(true);
        const problem = await signOut();
        setPending(false);
        if (problem) toast.error(problem);
      }}
    >
      Sign out
    </Button>
  );
}
