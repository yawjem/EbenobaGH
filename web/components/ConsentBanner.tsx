'use client';
import { useEffect, useState } from 'react';
import { getConsent, setConsent } from '@/lib/track';

export function ConsentBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(getConsent() === null); }, []);
  if (!show) return null;
  const pick = (v: 'yes' | 'no') => { setConsent(v); setShow(false); };
  return (
    <div className="st-consent" role="dialog" aria-label="Personalisation">
      <p>Ebenoba GH can remember what you view and search to recommend products and tell you about deals you may like. You can change this at any time in your account.</p>
      <div><button className="btn ghost sm" onClick={() => pick('no')}>No thanks</button> <button className="btn sm" onClick={() => pick('yes')}>Allow</button></div>
    </div>);
}
