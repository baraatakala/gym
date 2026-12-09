import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router/dom';
import './styles.css';
import { env } from '@/lib/env';
import { queryClient } from '@/data/queryClient';
import { AuthProvider } from '@/auth/AuthProvider';
import { Toaster } from '@/components/ui/Toaster';
import { ConfigErrorScreen } from '@/pages/ErrorScreens';
import { router } from './router';

const root = createRoot(document.getElementById('root')!);

root.render(
  <StrictMode>
    {env.problem ? (
      <ConfigErrorScreen problem={env.problem} />
    ) : (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    )}
  </StrictMode>,
);
