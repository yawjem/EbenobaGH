'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { toE164Gh } from '@/lib/format';

const friendly = (m: string) =>
  /invalid login|invalid credentials/i.test(m) ? 'The email or password is not right.'
  : /not confirmed/i.test(m) ? 'Please confirm your email first. A new code was sent.'
  : /already registered|already exists/i.test(m) ? 'This email already has an account. Sign in instead.'
  : /rate limit|too many|security purposes/i.test(m) ? 'Too many tries. Please wait a minute and try again.'
  : /expired|invalid.*(token|otp|code)|token.*invalid/i.test(m) ? 'That code is wrong or has expired.'
  : /sms|provider|sender/i.test(m) ? 'The SMS could not be sent right now. Please try again a bit later.'
  : m;

// only ever return to a page on this site
const safeNext = (n: string | null) => (n && /^\/(?!\/)/.test(n) && !n.startsWith('/signin') ? n : null);

function Form() {
  const router = useRouter(); const sp = useSearchParams();
  const { session, profile, loading } = useSession();
  const next = safeNext(sp.get('next'));
  const [tab, setTab] = useState<'email' | 'phone'>('email');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
  const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [info, setInfo] = useState<string | null>(null);

  // signed in already (or just now): go where they were headed
  useEffect(() => {
    if (loading || !session || !profile) return;
    // Staff go straight to their own screen. A shopper's "next" (e.g. a product page) is ignored for them,
    // unless it already points inside their area (/admin..., /rider..., or a scanned slip).
    const area = profile.role === 'admin' ? '/admin' : profile.role === 'rider' ? '/rider' : null;
    if (area) router.replace(next && (next.startsWith(area) || next.startsWith('/scan/')) ? next : area);
    else router.replace(next ?? '/');
  }, [loading, session?.user.id, profile?.id]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); setInfo(null); try { await fn(); } finally { setBusy(false); } };

  const submitEmail = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (mode === 'up' && password.length < 6) return setErr('Choose a password with at least 6 characters.');
    const em = email.trim();
    const res = mode === 'in' ? await supabase.auth.signInWithPassword({ email: em, password })
      : await supabase.auth.signUp({ email: em, password, options: { data: { full_name: name.trim() } } });
    if (res.error) {
      if (/not confirmed/i.test(res.error.message)) { await supabase.auth.resend({ type: 'signup', email: em }); setStep('code'); }
      return setErr(friendly(res.error.message));
    }
    if (mode === 'up' && !res.data.session) { setStep('code'); setInfo(`A 6-digit code was sent to ${em}.`); }
  }); };
  const verifyEmail = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
    if (error) setErr(friendly(error.message));
  }); };

  const sendPhone = (e?: React.FormEvent) => { e?.preventDefault(); run(async () => {
    const e164 = toE164Gh(phone); if (!e164) return setErr('Enter a Ghana mobile number, e.g. 024 412 3456.');
    const { error } = await supabase.auth.signInWithOtp({ phone: e164, options: { data: name.trim() ? { full_name: name.trim() } : undefined } });
    if (error) return setErr(friendly(error.message));
    setStep('code'); setInfo('A 6-digit code was sent by SMS.');
  }); };
  const verifyPhone = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase.auth.verifyOtp({ phone: toE164Gh(phone)!, token: code.trim(), type: 'sms' });
    if (error) setErr(friendly(error.message));
  }); };

  const google = () => run(async () => {
    const back = `${location.origin}/signin${next ? `?next=${encodeURIComponent(next)}` : ''}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } });
    if (error) setErr(friendly(error.message));
  });

  const reset = () => { setStep('form'); setCode(''); setErr(null); setInfo(null); };

  return (
    <div className="st-auth st-box">
      <h1 style={{ marginBottom: 12 }}>{step === 'code' ? 'Enter your code' : mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
      {err && <div className="st-note err" role="alert">{err}</div>}
      {info && <div className="st-note ok">{info}</div>}

      {step === 'form' && (<>
        <div className="st-tabs"><button className={tab === 'email' ? 'on' : ''} onClick={() => { setTab('email'); reset(); }}>Email</button><button className={tab === 'phone' ? 'on' : ''} onClick={() => { setTab('phone'); reset(); }}>Phone</button></div>
        {tab === 'email' ? (
          <form className="st-form" onSubmit={submitEmail}>
            {mode === 'up' && <input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
            <input type="email" required placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <input type="password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
            <button className="btn" style={{ padding: 13 }} disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
            <button type="button" className="st-link" style={{ color: 'var(--primary)' }} onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr(null); }}>{mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}</button>
          </form>
        ) : (
          <form className="st-form" onSubmit={sendPhone}>
            <input placeholder="Your name (new accounts)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            <input placeholder="Phone, e.g. 024 412 3456" inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            <button className="btn" style={{ padding: 13 }} disabled={busy}>{busy ? 'Sending…' : 'Send me a code'}</button>
          </form>)}
        <div className="st-or">or</div>
        <button className="btn ghost" style={{ width: '100%', padding: 12 }} onClick={google} disabled={busy}>Continue with Google</button>
      </>)}

      {step === 'code' && (
        <form className="st-form" onSubmit={tab === 'email' ? verifyEmail : verifyPhone}>
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button className="btn" style={{ padding: 13 }} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Confirm'}</button>
          <button type="button" className="st-link" onClick={() => (tab === 'email' ? supabase.auth.resend({ type: 'signup', email: email.trim() }).then(() => setInfo('A new code was sent.')) : sendPhone())}>Send a new code</button>
          <button type="button" className="st-link" onClick={reset}>Back</button>
        </form>)}
    </div>
  );
}
export default function SignIn() { return <Suspense fallback={null}><Form /></Suspense>; }
