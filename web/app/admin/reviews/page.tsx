'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const PAGE = 30;
export default function AdminReviews() {
  const [rows, setRows] = useState<any[] | null>(null); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | 'low' | 'hidden'>('all'); const [msg, setMsg] = useState('');
  const load = useCallback(async (reset: boolean) => {
    setBusy(true); const last = reset ? null : rows?.[rows.length - 1];
    let q = supabase.from('reviews').select('id,rating,comment,created_at,seller_reply,is_hidden,products(id,title,shops(name))').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE);
    if (filter === 'low') q = q.lte('rating', 2).eq('is_hidden', false);
    if (filter === 'hidden') q = q.eq('is_hidden', true);
    if (last) q = q.or(`created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id})`);
    const { data } = await q; const got = data ?? [];
    setRows((cur) => (reset || !cur ? got : [...cur, ...got])); setDone(got.length < PAGE); setBusy(false);
  }, [rows, filter]);
  useEffect(() => { load(true); /* eslint-disable-next-line */ }, [filter]);
  const hide = async (r: any) => {
    const { error } = await supabase.from('reviews').update({ is_hidden: !r.is_hidden }).eq('id', r.id);
    setMsg(error ? 'Could not update: ' + error.message : r.is_hidden ? 'Review is public again.' : 'Review hidden. It no longer counts towards the rating.');
    setRows((cur) => (cur ?? []).map((x) => (x.id === r.id ? { ...x, is_hidden: !r.is_hidden } : x)));
  };
  return (
    <div>
      <p className="muted small">Hide reviews that contain abuse, personal details or spam. Hidden reviews are removed from the product page and the rating. Do not hide a review only because it is negative.</p>
      <div className="filters" style={{ display: 'flex', gap: 8, margin: '10px 0' }}>{([['all', 'Newest'], ['low', '1-2 stars'], ['hidden', 'Hidden']] as const).map(([k, n]) => <button key={k} className={`btn sm ${filter === k ? '' : 'ghost'}`} onClick={() => setFilter(k)}>{n}</button>)}</div>
      {msg && <p role="status">{msg}</p>}
      {rows === null ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted">No reviews here.</p> : (
        <div className="table-wrap"><table><thead><tr><th>Rating</th><th>Review</th><th>Product / shop</th><th>Date</th><th></th></tr></thead><tbody>
          {rows.map((r) => (<tr key={r.id} style={r.is_hidden ? { opacity: .55 } : undefined}>
            <td>{'★'.repeat(r.rating)}<span style={{ color: '#ccc' }}>{'★'.repeat(5 - r.rating)}</span></td>
            <td style={{ maxWidth: 380 }}>{r.comment || <span className="muted">(no comment)</span>}{r.seller_reply && <div className="muted small">Seller: {r.seller_reply}</div>}</td>
            <td>{r.products?.title}<div className="muted small">{r.products?.shops?.name}</div></td>
            <td>{new Date(r.created_at).toLocaleDateString('en-GH')}</td>
            <td><button className="btn ghost sm" onClick={() => hide(r)}>{r.is_hidden ? 'Unhide' : 'Hide'}</button></td></tr>))}
        </tbody></table></div>)}
      {rows && !done && <p><button className="btn ghost" disabled={busy} onClick={() => load(false)}>{busy ? 'Loading…' : 'Show more'}</button></p>}
    </div>
  );
}
