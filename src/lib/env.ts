/**
 * Build-time configuration. Only two values, both public by design: the project
 * URL and the publishable key. Row-level security in the database decides what
 * the key can reach (nothing, unless signed in as the registered owner).
 */
export type EnvProblem = 'missing' | 'secret-key';

export interface AppEnv {
  supabaseUrl: string;
  supabaseKey: string;
  problem: EnvProblem | null;
}

/** True when the key would give its holder admin rights, so it must never ship to a browser. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  // Legacy JWT keys: the role claim says whether it is anon or service_role.
  const parts = key.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: unknown };
      return payload.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

export function readEnv(raw: { url?: string; key?: string }): AppEnv {
  const supabaseUrl = raw.url?.trim() ?? '';
  const supabaseKey = raw.key?.trim() ?? '';
  let problem: EnvProblem | null = null;
  if (!supabaseUrl || !supabaseKey) problem = 'missing';
  else if (isSecretKey(supabaseKey)) problem = 'secret-key';
  return { supabaseUrl, supabaseKey, problem };
}

export const env = readEnv({
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});
