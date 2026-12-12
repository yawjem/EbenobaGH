'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';

export function Stars({ value, onChange, size = 22 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <span role={onChange ? 'radiogroup' : 'img'} aria-label={`${value} out of 5 stars`} style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => onChange
        ? <button type="button" key={n} role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => onChange(n)} style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: size, color: n <= value ? '#F5A623' : '#D5D5D5', padding: 0 }}>★</button>
        : <span key={n} style={{ fontSize: size, color: n <= Math.round(value) ? '#F5A623' : '#D5D5D5' }}>★</span>)}
    </span>
  );
}
const LABEL = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Excellent'];

// One review for one delivered item.
export function ReviewForm({ item, onDone, onCancel }: { item: { order_item_id: string; product_id: string; title?: string }; onDone: () => void; onCancel?: () => void }) {
  const { session } = useSession();
  const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    if (!session) return; if (!rating) return setErr('Choose a star rating first.');
    setBusy(true); setErr(null);
    const { error } = await supabase.from('reviews').insert({ product_id: item.product_id, order_item_id: item.order_item_id, buyer_id: session.user.id, rating, comment: comment.trim() || null });
    setBusy(false);
    if (error) return setErr(error.message.includes('duplicate') ? 'This item has already been reviewed.' : 'The review could not be saved. Please try again.');
    onDone();
  };
  return (
    <div className="st-box" style={{ marginTop: 10 }}>
      {item.title && <b>{item.title}</b>}
      <div style={{ margin: '6px 0' }}><Stars value={rating} onChange={setRating} size={30} /> <span className="muted small">{LABEL[rating]}</span></div>
      <textarea className="st-input" rows={3} maxLength={2000} placeholder="What was good or bad? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {err && <div className="st-note err">{err}</div>}
      <div className="sc-actions" style={{ marginTop: 8 }}><button className="btn sm" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Submit review'}</button>{onCancel && <button className="btn ghost sm" onClick={onCancel}>Cancel</button>}</div>
      <p className="muted small" style={{ margin: '6px 0 0' }}>Reviews are public and show your first name and the first letter of your last name. A review can be changed for 14 days.</p>
    </div>
  );
}
