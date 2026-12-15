'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from './session';

// Pages that need a signed-in shopper: sends everyone else to sign in and brings them back.
// (Real protection is Supabase row-level security; this only decides what the page shows.)
export function useRequireSignIn() {
  const s = useSession(); const router = useRouter(); const path = usePathname();
  useEffect(() => { if (!s.loading && !s.session) router.replace(`/signin?next=${encodeURIComponent(path + (typeof window !== 'undefined' ? window.location.search : ''))}`); }, [s.loading, s.session, path]);
  return s;
}
