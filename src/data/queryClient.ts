import { MutationCache, QueryClient } from '@tanstack/react-query';
import { errorMessage, toAppError } from '@/lib/errors';
import { toast } from '@/lib/toast';

export const queryClient = new QueryClient({
  // Every failed write is reported once, in plain words. Forms that show the
  // error next to the field set `meta: { inlineError: true }` instead.
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (!mutation.options.meta?.inlineError) toast.error(errorMessage(error));
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry once for flaky networks, never for errors a retry cannot fix.
      retry: (failureCount, error) => {
        const kind = toAppError(error).kind;
        if (kind === 'auth' || kind === 'forbidden') return false;
        return failureCount < 1;
      },
    },
    mutations: { retry: false },
  },
});

/** Query keys in one place, so invalidation never misses a screen. */
export const keys = {
  owner: (userId: string) => ['owner', userId] as const,
  settings: ['settings'] as const,
  activeSession: ['active-session'] as const,
  session: (id: number) => ['session', id] as const,
  sessionExercises: (id: number) => ['session-exercises', id] as const,
  lastPerformance: (sessionId: number) => ['last-performance', sessionId] as const,
  sessions: ['sessions'] as const,
  setLog: ['set-log'] as const,
  plans: ['plans'] as const,
  /** Under plans, so whatever refreshes the plans refreshes their exercises too. */
  planItems: ['plans', 'items'] as const,
  plan: (id: number) => ['plan', id] as const,
  exercises: ['exercises'] as const,
  bodyWeight: ['body-weight'] as const,
};

/** Everything a workout write can change: the workout itself, history, analytics, usage counts. */
export function invalidateWorkoutData(sessionId?: number) {
  const tasks = [
    queryClient.invalidateQueries({ queryKey: keys.activeSession }),
    queryClient.invalidateQueries({ queryKey: keys.sessions }),
    queryClient.invalidateQueries({ queryKey: keys.setLog }),
    queryClient.invalidateQueries({ queryKey: keys.plans }),
    queryClient.invalidateQueries({ queryKey: keys.exercises }),
  ];
  if (sessionId !== undefined) {
    tasks.push(
      queryClient.invalidateQueries({ queryKey: keys.session(sessionId) }),
      queryClient.invalidateQueries({ queryKey: keys.sessionExercises(sessionId) }),
    );
  }
  return Promise.all(tasks);
}
