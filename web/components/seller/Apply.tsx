'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { friendlyError } from '@/lib/seller';
import { REGIONS } from '@/lib/format';

export default function Apply() {
  const { session, profile, refreshProfile } = useSession();
  const [app, setApp] = useState<any>(null); const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ shop_name: '', description: '', phone: profile?.phone ?? '', region: 'Greater Accra', city: '', address: '' });
  const load = async () => {
    if (!session) return;
    const { data } = await supabase.from('seller_applications').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    setApp(data); setReady(true); if (data?.status === 'approved') refreshProfile();
  };
  useEffect(() => { load(); }, [session?.user.id]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    const { error } = await supabase.rpc('apply_as_seller', { p_shop_name: f.shop_name, p_description: f.description, p_phone: f.phone, p_region: f.region, p_city: f.city, p_address: f.address });
    setBusy(false);
    if (error) return setErr(friendlyError(error.message));
    load();
  };
  if (!ready) return <div className="st-skel" style={{ height: 240 }} />;
  if (app?.status === 'pending') return <div className="st-note gold" style={{ maxWidth: 620 }}><b>Application received</b><p>“{app.shop_name}” is waiting for approval. A notification is sent as soon as it is reviewed.</p></div>;
  if (app?.status === 'approved' || profile?.role === 'seller') return <div className="st-note ok" style={{ maxWidth: 620 }}><b>The application is approved</b><p>The shop is being set up. Refresh this page in a moment to open the seller centre.</p><button className="btn" onClick={() => location.reload()}>Refresh</button></div>;
  return (
    <form onSubmit={submit} style={{ maxWidth: 620 }}>
      <h1>Sell on Ebenoba GH</h1>
      <p className="muted">Every application is reviewed before the shop goes live.</p>
      {app?.status === 'rejected' && <div className="st-note err"><b>The last application was not approved.</b>{app.reject_reason ? <p>Reason: {app.reject_reason}</p> : null}<p>The details can be corrected and sent again.</p></div>}
      {err && <div className="st-note err">{err}</div>}
      <div className="st-form">
        <input required placeholder="Business / shop name" value={f.shop_name} onChange={(e) => setF({ ...f, shop_name: e.target.value })} />
        <textarea rows={3} placeholder="What is sold? (short description)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="st-input" />
        <input required placeholder="Business phone (e.g. 024xxxxxxx)" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <div className="st-row2">
          <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
          <input required placeholder="City / town" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
        </div>
        <input placeholder="Shop address / landmark (where items are collected)" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send application'}</button>
      </div>
    </form>
  );
}
