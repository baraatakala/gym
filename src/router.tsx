import { createBrowserRouter } from 'react-router';
import { RootLayout } from '@/components/RootLayout';
import { FullScreenLoader, RequireOwner } from '@/auth/RequireOwner';
import { AppShell } from '@/components/AppShell';
import { LoginPage } from '@/pages/LoginPage';
import { TodayPage } from '@/pages/TodayPage';
import { WorkoutPage } from '@/pages/workout/WorkoutPage';
import { HistoryPage } from '@/pages/history/HistoryPage';
import { SessionDetailPage } from '@/pages/history/SessionDetailPage';
import { LogWorkoutPage } from '@/pages/history/LogWorkoutPage';
import { PlansPage } from '@/pages/PlansPage';
import { PlanEditorPage } from '@/pages/PlanEditorPage';
import { ExercisesPage } from '@/pages/exercises/ExercisesPage';
import { BodyWeightPage } from '@/pages/BodyWeightPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { RouteErrorScreen } from '@/pages/ErrorScreens';

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteErrorScreen />,
    hydrateFallbackElement: <FullScreenLoader />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        element: <RequireOwner />,
        children: [
          {
            element: <AppShell />,
            errorElement: <RouteErrorScreen />,
            children: [
              { index: true, element: <TodayPage /> },
              { path: 'workout/:id', element: <WorkoutPage /> },
              { path: 'history', element: <HistoryPage /> },
              { path: 'history/log', element: <LogWorkoutPage /> },
              { path: 'history/:id', element: <SessionDetailPage /> },
              { path: 'plans', element: <PlansPage /> },
              { path: 'plans/new', element: <PlanEditorPage /> },
              { path: 'plans/:id', element: <PlanEditorPage /> },
              { path: 'exercises', element: <ExercisesPage /> },
              // These two screens hold most of the chart code, so they load on demand.
              { path: 'exercises/:id', lazy: async () => ({ Component: (await import('@/pages/exercises/ExercisePage')).ExercisePage }) },
              { path: 'progress', lazy: async () => ({ Component: (await import('@/pages/progress/ProgressPage')).ProgressPage }) },
              { path: 'body-weight', element: <BodyWeightPage /> },
              { path: 'settings', element: <SettingsPage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);
