import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';

/** Signs in with email and password. Returns the sentence to show when it fails, or null. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? errorMessage(error) : null;
}

/**
 * Signs out on this device. Supabase has to confirm it, so without a connection the session stays and the returned
 * sentence says why; null when signed out.
 */
export async function signOut(): Promise<string | null> {
  const { error } = await supabase.auth.signOut();
  return error ? errorMessage(error) : null;
}
