'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Stars, ReviewForm } from './ReviewForm';

const PAGE = 10;
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });

export function Reviews({ productId }: { productId: string }) {
  const { session } = useSession();
  const [sum, setSum] = useState<any>(null); const [rows, setRows] = useState<any[]>([]); const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false); const [stars, setStars] = useState<number | null>(null);
  const [mine, setMine] = useState<any[]>([]); const [writing, setWriting] = useState(false); const [thanks, setThanks] = useState(false);

  const page = useCallback(async (reset: boolean, filter: number | null) => {
    setBusy(true);
    const last = reset ? null : rows[rows.length - 1];
    const { data } = await supabase.rpc('product_reviews', { p_product: productId, p_limit: PAGE, p_before: last?.created_at ?? null, p_before_id: last?.id ?? null, p_stars: filter });
    const got = (data as any[]) ?? [];
    setRows((cur) => (reset ? got : [...cur, ...got])); setDone(got.length < PAGE); setBusy(false);
  }, [productId, rows]);

  useEffect(() => { supabase.rpc('product_review_summary', { p_product: productId }).then(({ data }) => setSum(data)); }, [productId, thanks]);
  useEffect(() => { page(true, stars); /* eslint-disable-next-line */ }, [productId, stars, thanks]);
  useEffect(() => { if (session) supabase.rpc('my_reviewable_items', { p_product: productId }).then(({ data }) => setMine((data as any[]) ?? [])); else setMine([]); }, [session?.user.id, productId, thanks]);

  const count = Number(sum?.count ?? 0);
  return (
    <section id="reviews" style={{ marginTop: 32 }}>
      <h2 style={{ margin: '0 0 10px' }}>Customer reviews</h2>
      {mine.length > 0 && !writing && <div className="st-note gold"><b>You received this item.</b> <button className="sc-linkbtn" style={{ padding: 0 }} onClick={() => setWriting(true)}>Write a review</button></div>}
      {writing && mine[0] && <ReviewForm item={mine[0]} onCancel={() => setWriting(false)} onDone={() => { setWriting(false); setThanks(!thanks); }} />}
      {count === 0 ? <p className="muted">No reviews yet. Only customers who received the item can review it.</p> : (<>
        <div className="sc-split" style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
          <div><div style={{ fontSize: 40, fontWeight: 900, color: 'var(--navy)' }}>{Number(sum.avg).toFixed(1)}<span className="muted" style={{ fontSize: 16 }}> / 5</span></div><Stars value={Number(sum.avg)} /><div className="muted small">{count} review{count === 1 ? '' : 's'} from verified buyers</div></div>
          <div style={{ flex: 1, minWidth: 200, maxWidth: 380 }}>
            {[5, 4, 3, 2, 1].map((n) => { const c = Number(sum.stars?.[n] ?? 0); return (
              <button key={n} onClick={() => setStars(stars === n ? null : n)} aria-pressed={stars === n} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', border: 0, background: stars === n ? 'var(--blush)' : 'none', cursor: 'pointer', padding: '3px 4px', borderRadius: 6, font: 'inherit' }}>
                <span style={{ width: 28, textAlign: 'right' }}>{n}★</span><span style={{ flex: 1, height: 8, background: 'var(--border)', borderRadius: 99, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: (count ? (c / count) * 100 : 0) + '%', background: '#F5A623' }} /></span><span className="muted small" style={{ width: 28 }}>{c}</span></button>); })}
            {stars && <button className="sc-linkbtn" onClick={() => setStars(null)}>Show all reviews</button>}
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
              <Stars value={r.rating} size={16} /> <b style={{ marginLeft: 6 }}>{r.name}</b> <span className="muted small">· {when(r.created_at)} · Verified purchase</span>
              {r.comment && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{r.comment}</p>}
              {r.seller_reply && <div className="st-note teal" style={{ marginTop: 8 }}><b>Reply from the seller</b><div style={{ whiteSpace: 'pre-wrap' }}>{r.seller_reply}</div></div>}
            </div>))}
          {!rows.length && !busy && <p className="muted">No {stars}-star reviews.</p>}
          {!done && <p style={{ textAlign: 'center' }}><button className="btn ghost" disabled={busy} onClick={() => page(false, stars)}>{busy ? 'Loading…' : 'Show more reviews'}</button></p>}
        </div>
      </>)}
    </section>
  );
}
