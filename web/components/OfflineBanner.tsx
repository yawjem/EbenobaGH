'use client';
// "You seem to be offline" screen with a Try again button; the page reloads by itself when the connection returns.
import { useCallback, useEffect, useRef, useState } from 'react';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
async function reachable(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!URL_) return true;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try { await fetch(`${URL_}/auth/v1/health?t=${Date.now()}`, { signal: ctl.signal, cache: 'no-store', mode: 'no-cors' }); return true; }
  catch { return false; } finally { clearTimeout(t); }
}

export function OfflineBanner() {
  const [offline, setOffline] = useState(false); const [checking, setChecking] = useState(false);
  const was = useRef(false); const fails = useRef(0);
  const check = useCallback(async () => {
    setChecking(true); const ok = await reachable(); setChecking(false);
    if (ok) { fails.current = 0; setOffline(false); if (was.current) { was.current = false; window.location.reload(); } }
    else { fails.current += 1; if (fails.current >= 2 || navigator.onLine === false) { was.current = true; setOffline(true); } else setTimeout(check, 1500); }
  }, []);
  useEffect(() => {
    const on = () => check(); const off = () => { fails.current = 2; was.current = true; setOffline(true); };
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const vis = () => { if (document.visibilityState === 'visible') check(); }; document.addEventListener('visibilitychange', vis);
    check();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); document.removeEventListener('visibilitychange', vis); };
  }, [check]);
  // While offline look again every 4 s; while online look every 12 s, so a dropped connection is noticed without any tap.
  useEffect(() => { const i = setInterval(check, offline ? 4000 : 12000); return () => clearInterval(i); }, [offline, check]);
  if (!offline) return null;
  return (
    <div role="alert" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'var(--bg, #fff)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/offline.svg" alt="The Ebenoba cart tipped over, with its E on the ground" width={300} height={200} style={{ maxWidth: '80%', height: 'auto' }} />
      <h2 style={{ margin: '12px 0 6px' }}>You seem to be offline</h2>
      <p style={{ margin: 0, color: '#666', maxWidth: 360 }}>Check the mobile data or Wi-Fi connection. This page will reload by itself once the internet is back.</p>
      <button className="btn" style={{ marginTop: 18 }} disabled={checking} onClick={check}>{checking ? 'Checking…' : 'Try again'}</button>
    </div>
  );
}
