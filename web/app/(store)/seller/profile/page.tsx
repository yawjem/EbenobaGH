'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { PhotoButton } from '@/components/seller/PhotoButton';
import { uploadImage, useMyShop } from '@/lib/seller';
import { REGIONS } from '@/lib/format';

export default function Profile() {
  const { shop, reload } = useMyShop();
  const [f, setF] = useState<any>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => {
    if (!shop || f) return;
    setF({ name: shop.name ?? '', description: shop.description ?? '', phone: shop.phone ?? '', address_text: shop.address_text ?? '', region: shop.region ?? 'Greater Accra', city: shop.city ?? '', monthly_goal: shop.monthly_goal ? String(shop.monthly_goal) : '', logo_url: shop.logo_url ?? null });
  }, [shop?.id]);
  if (!shop || !f) return <div className="st-skel" style={{ height: 260 }} />;

  const changeLogo = async (blob: Blob) => {
    setMsg(null);
    try {
      const url = await uploadImage('shop-assets', shop.id, blob);
      const { error } = await supabase.from('shops').update({ logo_url: url }).eq('id', shop.id);
      if (error) throw new Error(error.message);
      setF({ ...f, logo_url: url }); reload();
    } catch (e: any) { setMsg({ ok: false, t: 'The picture could not be uploaded: ' + e.message }); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    if (f.name.trim().length < 2) return setMsg({ ok: false, t: 'The shop name is required.' });
    const goal = f.monthly_goal.trim() === '' ? null : Number(f.monthly_goal);
    if (goal !== null && (Number.isNaN(goal) || goal < 0)) return setMsg({ ok: false, t: 'The monthly goal must be a number.' });
    setBusy(true);
    const { error } = await supabase.from('shops').update({ name: f.name.trim(), description: f.description.trim() || null, phone: f.phone.trim() || null, address_text: f.address_text.trim() || null, region: f.region, city: f.city.trim() || null, monthly_goal: goal }).eq('id', shop.id);
    setBusy(false);
    if (error) return setMsg({ ok: false, t: 'Could not save: ' + error.message });
    reload(); setMsg({ ok: true, t: 'The business profile is updated.' });
  };
  return (
    <form onSubmit={save} style={{ maxWidth: 620 }}>
      <h1>Shop profile</h1>
      <div className="sc-logo">
        {f.logo_url ? <img src={f.logo_url} alt="" /> : <span>🏪</span>}
        <PhotoButton className="btn soft" onPicked={changeLogo}>Change the business picture</PhotoButton>
      </div>
      <label className="sc-lab">Shop name</label><input className="st-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label className="sc-lab">About the shop</label><textarea className="st-input" rows={4} value={f.description} placeholder="What is sold, the story, why customers can trust the shop" onChange={(e) => setF({ ...f, description: e.target.value })} />
      <label className="sc-lab">Business phone</label><input className="st-input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <label className="sc-lab">Where items are collected</label>
      <div className="st-row2"><select className="st-input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
        <input className="st-input" placeholder="City / town" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
      <input className="st-input" style={{ marginTop: 10 }} placeholder="Street / landmark" value={f.address_text} onChange={(e) => setF({ ...f, address_text: e.target.value })} />
      <small className="muted">Delivery fees are worked out from the region, so keep it accurate.</small>
      <label className="sc-lab">Monthly sales goal (GH₵)</label><input className="st-input" inputMode="decimal" placeholder="e.g. 5000" value={f.monthly_goal} onChange={(e) => setF({ ...f, monthly_goal: e.target.value })} />
      <p style={{ marginTop: 18 }}><Link href="/seller/payout-details">Payout account (mobile money or bank) →</Link></p>
      {msg && <div className={`st-note ${msg.ok ? 'ok' : 'err'}`}>{msg.t}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}
