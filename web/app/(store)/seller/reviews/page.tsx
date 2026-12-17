'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMyShop } from '@/lib/seller';
import { Stars } from '@/components/ReviewForm';

const PAGE = 20;
export default function SellerReviews() {
  const { shop } = useMyShop();
  const [rows, setRows] = useState<any[] | null>(null); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null); const [text, setText] = useState(''); const [err, setErr] = useState<string | null>(null);
  const [only, setOnly] = useState<'all' | 'noreply'>('all');
  const [product, setProduct] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setProduct(new URLSearchParams(location.search).get('product')); setReady(true); }, []);

  const load = useCallback(async (reset: boolean) => {
    if (!shop) return; setBusy(true);
    const last = reset ? null : rows?.[rows.length - 1];
    let q = supabase.from('reviews').select('id,rating,comment,created_at,seller_reply,is_hidden,products!inner(id,title,shop_id)').eq('products.shop_id', shop.id).eq('is_hidden', false)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE);
    if (only === 'noreply') q = q.is('seller_reply', null);
    if (product) q = q.eq('product_id', product);
    if (last) q = q.or(`created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id})`);
    const { data } = await q; const got = data ?? [];
    setRows((cur) => (reset || !cur ? got : [...cur, ...got])); setDone(got.length < PAGE); setBusy(false);
  }, [shop?.id, rows, only, product]);
  useEffect(() => { if (!ready || !shop) return; load(true); supabase.rpc('mark_reviews_seen', { p_product: product }); /* eslint-disable-next-line */ }, [shop?.id, only, product, ready]);

  const reply = async (id: string) => {
    setErr(null);
    const { error } = await supabase.from('reviews').update({ seller_reply: text.trim() || null }).eq('id', id);
    if (error) return setErr('The reply could not be saved: ' + error.message);
    setOpen(null); setText(''); load(true);
  };
  return (
    <div>
      <h1>Reviews</h1>
      {product && <p><a href="/seller/reviews" onClick={(e) => { e.preventDefault(); history.replaceState(null, '', '/seller/reviews'); setProduct(null); }}>Showing one product. Show all reviews</a></p>}
      <p className="muted">Customers who received an item can review it. One public reply per review can be added. A polite reply to a bad review builds trust.</p>
      <div className="st-filters">{([['all', 'All'], ['noreply', 'Not replied to']] as const).map(([k, n]) => <button key={k} className={`st-chip ${only === k ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setOnly(k)}>{n}</button>)}</div>
      {err && <div className="st-note err">{err}</div>}
      {rows === null ? <div className="st-skel" style={{ height: 160 }} /> : !rows.length ? <div className="st-empty"><p>No reviews here yet.</p></div> : rows.map((r) => (
        <div key={r.id} className="st-box sc-card">
          <div className="sc-split"><span><Stars value={r.rating} size={16} /> <b>{r.products?.title}</b></span><span className="muted small">{new Date(r.created_at).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
          {r.comment ? <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{r.comment}</p> : <p className="muted" style={{ margin: '6px 0 0' }}>No written comment.</p>}
          {r.seller_reply && open !== r.id && <div className="st-note teal" style={{ marginTop: 8 }}><b>Your reply</b><div style={{ whiteSpace: 'pre-wrap' }}>{r.seller_reply}</div></div>}
          {open === r.id ? (<div style={{ marginTop: 8 }}>
            <textarea className="st-input" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply publicly and politely. Never share phone numbers or ask the customer to leave the app." autoFocus />
            <div className="sc-actions" style={{ marginTop: 8 }}><button className="btn sm" onClick={() => reply(r.id)}>Post reply</button><button className="btn ghost sm" onClick={() => setOpen(null)}>Cancel</button></div></div>)
            : <button className="sc-linkbtn" onClick={() => { setOpen(r.id); setText(r.seller_reply ?? ''); }}>{r.seller_reply ? 'Edit reply' : 'Reply'}</button>}
        </div>))}
      {rows && !done && <p style={{ textAlign: 'center' }}><button className="btn ghost" disabled={busy} onClick={() => load(false)}>{busy ? 'Loading…' : 'Show more'}</button></p>}
    </div>
  );
}
