import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import type { Me } from '../lib/types';

interface AuthState { session: Session | null; me: Me | undefined; loading: boolean; error: Error | null; retry: () => void }
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const client = useQueryClient();
  useEffect(() => {
    if (!supabase) { setInitializing(false); return; }
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setInitializing(false); });
    const { data } = supabase.auth.onAuthStateChange((event, value) => {
      setSession(value);
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') client.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [client]);
  const query = useQuery({ queryKey: ['me', session?.user.id], queryFn: () => api<Me>('/auth/me'), enabled: Boolean(session), retry: false, refetchInterval: 60_000 });
  return <AuthContext.Provider value={{ session, me: query.data, loading: initializing || (Boolean(session) && query.isPending), error: query.error, retry: () => void query.refetch() }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider required'); return value; }
