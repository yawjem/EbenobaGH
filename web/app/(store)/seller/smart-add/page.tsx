'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PhotoButton } from '@/components/seller/PhotoButton';
import { runSmartAdd, setSmartDraft, smartAddQuota, uploadImage, useMyShop } from '@/lib/seller';

const SLOTS = [
  { title: 'The product', hint: 'Out of its box, or being used', required: true },
  { title: 'The box, outside', hint: 'The whole front of the packaging', required: true },
  { title: 'Writing on the box', hint: 'Close-up of the text, specs and label', required: false },
  { title: 'Inside the box', hint: 'What comes in it', required: false },
  { title: 'Anything else', hint: 'Back of the box, barcode, extra angle', required: false },
];
const STAGES = ['Uploading the pictures…', 'Reading the box…', 'Writing the listing…'];
type Pic = { blob: Blob; url: string } | null;

export default function SmartAdd() {
  const { shop } = useMyShop(); const router = useRouter();
  const [pics, setPics] = useState<Pic[]>([null, null, null, null, null]);
  const [busy, setBusy] = useState(false); const [stage, setStage] = useState(0); const [err, setErr] = useState<string | null>(null);
  const [quota, setQuota] = useState<{ used: number; limit: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => { smartAddQuota().then(setQuota); return () => { if (timer.current) clearInterval(timer.current); }; }, []);
  const left = quota ? quota.limit - quota.used : null;
  const ready = !!pics[0] && !!pics[1];

  const go = async () => {
    if (!shop || !ready) return;
    setBusy(true); setStage(0); setErr(null);
    try {
      const folder = `${shop.id}/smart-${Date.now()}`; const urls: string[] = [];
      for (const p of pics) if (p) urls.push(await uploadImage('product-media', folder, p.blob));
      setStage(1); timer.current = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 4000);
      const r: any = await runSmartAdd(urls);
      if (timer.current) clearInterval(timer.current);
      if (!r.ok) { setBusy(false); return setErr(r.message + (r.problems?.length ? ` Tip: ${r.problems.join('. ')}.` : '')); }
      setSmartDraft({ listing: r.listing, photos: urls });
      router.replace('/seller/products/new');
    } catch (e: any) {
      if (timer.current) clearInterval(timer.current);
      setBusy(false); setErr('The pictures could not be uploaded. ' + (e?.message ?? 'Check the internet connection and try again.'));
    }
  };

  if (busy) return (
    <div style={{ textAlign: 'center', padding: '50px 16px' }}>
      <div style={{ fontSize: 44 }}>✨</div>
      <h2>{STAGES[stage]}</h2><p className="muted">This usually takes 10 to 20 seconds. Please keep this page open.</p>
      <div className="st-skel" style={{ height: 14, maxWidth: 360, margin: '24px auto 10px' }} /><div className="st-skel" style={{ height: 14, maxWidth: 300, margin: '0 auto 10px' }} /><div className="st-skel" style={{ height: 14, maxWidth: 220, margin: '0 auto' }} />
    </div>);

  return (
    <div style={{ maxWidth: 780 }}>
      <h1>✨ Smart Add</h1>
      <div className="st-note gold">
        <b>Add the pictures. The listing is drafted automatically.</b>
        <p style={{ margin: '6px 0 0' }}>Smart Add reads the box and the product and drafts the name, description and details. Everything is checked afterwards, and what it could not find (like the price and stock) is filled in by the seller.</p>
        {left !== null && <p style={{ margin: '8px 0 0' }}><b>{left > 0 ? `${left} free Smart Add${left === 1 ? '' : 's'} left this month` : 'No free Smart Adds left this month'}</b></p>}
      </div>
      <label className="sc-lab">PICTURES (UP TO 5)</label>
      <div className="sc-slots five">
        {SLOTS.map((s, i) => { const p = pics[i]; return (
          <div key={i} className={`sc-slot ${p ? '' : 'empty'}`}>
            <PhotoButton className="fill" label={s.title} onPicked={(b) => setPics((a) => a.map((x, k) => (k === i ? { blob: b, url: URL.createObjectURL(b) } : x)))}>
              {p ? <img src={p.url} alt="" /> : <span className="sc-add">📷<b>Add photo</b></span>}
            </PhotoButton>
            {p && <button type="button" className="sc-clear" aria-label="Remove picture" onClick={() => setPics((a) => a.map((x, k) => (k === i ? null : x)))}>×</button>}
            <div className="sc-slot-cap"><b>{s.title}{s.required && <span style={{ color: 'var(--primary)' }}> *</span>}</b><small>{s.hint}</small></div>
          </div>); })}
      </div>
      <p className="muted" style={{ fontSize: 13 }}>Tips: good light, no blur, and the printed text sharp and filling the picture. If the product has no box, skip the box pictures and add close-ups of the product instead.</p>
      {err && <div className="st-note err">{err}</div>}
      <div className="sc-actions"><button className="btn" disabled={!ready || (left !== null && left <= 0)} onClick={go}>Draft the listing with Smart Add</button>
        <button className="btn ghost" onClick={() => router.push('/seller/products/new')}>Add it by hand instead</button></div>
      {!ready && <p className="muted" style={{ fontSize: 13 }}>Add the first two pictures to continue.</p>}
    </div>
  );
}
