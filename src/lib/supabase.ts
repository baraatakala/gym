import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { env } from './env';

/**
 * The one Supabase client. It is created with the publishable key only; when the
 * configuration is missing or unsafe the app renders a setup screen instead of
 * any page, so this placeholder client never makes a request.
 */
export const supabase = createClient<Database>(
  env.problem ? 'https://not-configured.invalid' : env.supabaseUrl,
  env.problem ? 'not-configured' : env.supabaseKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export type Tables = Database['public']['Tables'];
export type Views = Database['public']['Views'];
