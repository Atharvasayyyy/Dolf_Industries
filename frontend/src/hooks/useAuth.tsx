import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { api, ApiError } from '../lib/api';
import { PERMISSION_DENIED_EVENT } from '../lib/permission-events';
import type { Me } from '../lib/types';

interface AuthState { session: Session | null; me: Me | undefined; loading: boolean; error: Error | null; retry: () => void }
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const identity = useRef<string | undefined>();
  const client = useQueryClient();
  useEffect(() => {
    if (!supabase) { setInitializing(false); return; }
    void supabase.auth.getSession().then(({ data }) => { identity.current=data.session?.user.id; setSession(data.session); setInitializing(false); });
    const { data } = supabase.auth.onAuthStateChange((event, value) => {
      setSession(value);
      if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && identity.current !== value?.user.id)) client.clear();
      identity.current=value?.user.id;
    });
    return () => data.subscription.unsubscribe();
  }, [client]);
  const query = useQuery({ queryKey: ['me', session?.user.id], queryFn: () => api<Me>('/auth/me'), enabled: Boolean(session), retry: false, refetchInterval: 60_000, refetchOnWindowFocus:'always' });
  useEffect(()=>{
    const refresh=()=>{if(session)void client.cancelQueries({queryKey:['me']}).then(()=>client.invalidateQueries({queryKey:['me']}));};
    window.addEventListener('focus',refresh);
    window.addEventListener(PERMISSION_DENIED_EVENT,refresh);
    return()=>{window.removeEventListener('focus',refresh);window.removeEventListener(PERMISSION_DENIED_EVENT,refresh);};
  },[client,session]);
  useEffect(()=>{
    if(query.error instanceof ApiError&&query.error.code==='INACTIVE_USER'){
      sessionStorage.setItem('dolf-session-notice','Your account is inactive. Contact your administrator to restore access.');
      setSession(null);client.clear();
      void supabase?.auth.signOut({scope:'local'}).catch(()=>{});
    }
  },[query.error,client]);
  return <AuthContext.Provider value={{ session, me: query.error?undefined:query.data, loading: initializing || (Boolean(session) && query.isPending), error: query.error, retry: () => void query.refetch() }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider required'); return value; }
