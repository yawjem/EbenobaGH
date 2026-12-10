'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { claimGuestEvents } from './track';

export type Profile = { id: string; full_name: string | null; email: string | null; phone: string | null; role: string; promo_push_enabled: boolean };
type Ctx = { session: Session | null; profile: Profile | null; loading: boolean; refreshProfile: () => Promise<void> };
const C = createContext<Ctx>({ session: null, profile: null, loading: true, refreshProfile: async () => {} });
export const useSession = () => useContext(C);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const ref = useRef<Session | null>(null);

  const load = async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    const { data } = await supabase.from('profiles').select('id,full_name,email,phone,role,promo_push_enabled').eq('id', s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => { ref.current = data.session; setSession(data.session); await load(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      ref.current = s; setSession(s);
      // never await inside this callback (it can deadlock the auth client); defer the profile read
      setTimeout(() => { load(s); if (event === 'SIGNED_IN' && s) claimGuestEvents(); }, 0);
    });
    // coming back to the tab re-reads the profile, so a newly approved seller sees their shop without signing in again
    const onVis = () => { if (document.visibilityState === 'visible' && ref.current) load(ref.current); };
    document.addEventListener('visibilitychange', onVis);
    return () => { sub.subscription.unsubscribe(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return <C.Provider value={{ session, profile, loading, refreshProfile: () => load(session) }}>{children}</C.Provider>;
}
