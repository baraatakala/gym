import { isRouteErrorResponse, useRouteError } from 'react-router';
import { PlateMark } from '@/components/PlateMark';
import { Button } from '@/components/ui/Button';
import { NotFoundPage } from './NotFoundPage';

/** Shown instead of the app when the build has no usable Supabase settings. */
export function ConfigErrorScreen({ problem }: { problem: 'missing' | 'secret-key' }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-5 py-10">
      <PlateMark className="size-12" />
      <h1 className="display text-[44px]">{problem === 'secret-key' ? 'Wrong kind of key' : 'Not set up yet'}</h1>
      {problem === 'secret-key' ? (
        <p className="text-[16px]">
          This build was given a Supabase <strong>secret</strong> (service-role) key. That key bypasses every security rule, so the app refuses to use it in a
          browser. Set <code className="rounded bg-sunken px-1.5">VITE_SUPABASE_PUBLISHABLE_KEY</code> to the project’s <strong>publishable</strong> key (it
          starts with <code className="rounded bg-sunken px-1.5">sb_publishable_</code>), rotate the secret key in Supabase, and build again.
        </p>
      ) : (
        <p className="text-[16px]">
          Set <code className="rounded bg-sunken px-1.5">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-sunken px-1.5">VITE_SUPABASE_PUBLISHABLE_KEY</code> (in <code className="rounded bg-sunken px-1.5">.env.local</code>, or
          in the hosting provider’s environment variables), then build again.
        </p>
      )}
    </main>
  );
}

const isChunkError = (error: unknown) =>
  error instanceof Error && /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(error.message);

/** Route-level error boundary. */
export function RouteErrorScreen() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  const chunk = isChunkError(error);
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-xl flex-col justify-center gap-4 px-5 py-10">
      <h1 className="display text-[44px]">{chunk ? 'A new version is ready' : 'This page hit a problem'}</h1>
      <p className="text-[16px] text-ink-2">
        {chunk
          ? 'The app was updated while this tab was open. Reload to get the new version; nothing you saved is lost.'
          : 'Reload the page. If it keeps happening, go back to Today and try again. Saved workouts are not affected.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Reload
        </Button>
        <Button onClick={() => window.location.assign('/')}>Go to Today</Button>
      </div>
    </main>
  );
}
