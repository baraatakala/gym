import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { useAuth } from '@/auth/context';
import { FullScreenLoader } from '@/auth/RequireOwner';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/fields';
import { PlateMark } from '@/components/PlateMark';

export function LoginPage() {
  const { status } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'signed-in') return <Navigate to={from.startsWith('/login') ? '/' : from} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setPending(false);
    if (signInError) setError(errorMessage(signInError));
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <PlateMark className="mb-6 size-14" />
      <h1 className="display text-[56px]">Gym Tracker</h1>
      <p className="mt-3 text-[16px] text-ink-2">Sign in to log today’s training.</p>

      <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[15px] text-ink">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" loading={pending} disabled={!email.trim() || !password}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-[14px] text-ink-2">Only the tracker’s owner can sign in. There is no sign-up.</p>
    </main>
  );
}
