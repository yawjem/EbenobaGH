'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

// A slim bar for visitors on an Android phone, once an app file has been added in Admin → Settings.
export function AppBanner({ show }: { show: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!show || !/Android/i.test(navigator.userAgent)) return;
    try { if (sessionStorage.getItem('app-banner-closed')) return; } catch { /* ignore */ }
    setOn(true);
  }, [show]);
  if (!on) return null;
  return (
    <div className="st-appbar">
      <span>Get the Ebenoba GH app: alerts, delivery tracking and Ebo.</span>
      <Link href="/download" className="btn sm">Download</Link>
      <button aria-label="Close" onClick={() => { setOn(false); try { sessionStorage.setItem('app-banner-closed', '1'); } catch { /* ignore */ } }}>×</button>
    </div>);
}
