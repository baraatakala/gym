import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

export interface AuthState {
  status: AuthStatus;
  session: Session | null;
}

export const AuthContext = createContext<AuthState>({ status: 'loading', session: null });

export const useAuth = () => useContext(AuthContext);
