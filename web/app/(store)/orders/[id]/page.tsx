'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useRequireSignIn } from '@/lib/guard';
import { useCart } from '@/lib/cart';
import { dateTime, ghs, STATUS_LABEL, TIMELINE } from '@/lib/format';
import { ReviewForm } from '@/components/ReviewForm';

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { session, loading } = useRequireSignIn();
  const cart = useCart();
  const [order, setOrder] = useState<any>(null);
  const [pkgs, setPkgs] = useState<any[]>([]);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [toReview, setToReview] = useState<Record<string, any>>({});   // order_item_id -> item still waiting for a review
  const [rating, setRating] = useState<string | null>(null);
  const loadReviewable = useCallback(async () => { const { data } = await supabase.rpc('my_reviewable_items'); setToReview(Object.fromEntries(((data as any[]) ?? []).map((x) => [x.order_item_id, x]))); }, []);
  useEffect(() => { loadReviewable(); }, [loadReviewable]);
  const status = useRef<string | null>(null);

  const load = useCallback(async () => {
    const [o, p] = await Promise.all([
      supabase.from('orders').select('*').eq('id', id).maybeSingle(),
      supabase.from('packages').select('*, shops(name), order_items(*), package_status_history(status,created_at)').eq('order_id', id).order('package_index'),
    ]);
    if (!o.data) { setMissing(true); return; }
    status.current = o.data.status; setOrder(o.data); setPkgs(p.data ?? []);
    const ids = (p.data ?? []).map((x: any) => x.id);
    if (ids.length) { const { data: pn } = await supabase.from('package_pins').select('package_id,pin').in('package_id', ids); setPins(Object.fromEntries((pn ?? []).map((x: any) => [x.package_id, x.pin]))); }
  }, [id]);

  useEffect(() => {
    if (!session) return;
    load();
    // live: payment confirmed, or a seller / rider / admin changes a package
    const ch = supabase.channel('order-' + id).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'packages', filter: `order_id=eq.${id}` }, load).subscribe();
    // safety net while payment is pending (e.g. after returning from Paystack)
    const t = setInterval(() => { if (!status.current || status.current === 'awaiting_payment') load(); }, 4000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [session?.user.id, id, load]);

  // once paid, the server removes the bought items from the cart; make sure this page shows that straight away
  useEffect(() => { if (order?.status === 'paid') cart.refresh(); }, [order?.status]);

  if (loading || !session) return <div className="st-skel" style={{ height: 240 }} />;
  if (missing) return <div className="st-empty"><h2>Order not found</h2><Link className="btn" href="/orders">My orders</Link></div>;
  if (!order) return <div className="st-skel" style={{ height: 240 }} />;

  return (
    <>
      <Link href="/orders" className="muted small">← My orders</Link>
      <h1 style={{ marginTop: 6 }}>{order.order_number}</h1>
      <p className="muted">Placed {dateTime(order.created_at)} · Total {ghs(order.total)}</p>
      {order.status === 'awaiting_payment' && <div className="st-note gold">Waiting for payment confirmation. If you already approved the MoMo prompt, this updates by itself in a few seconds.</div>}
      {['cancelled', 'expired'].includes(order.status) && <div className="st-note" style={{ background: 'var(--surface)' }}>This order was not paid and has been cancelled.</div>}

      {pkgs.map((p, idx) => {
        const reached = new Set((p.package_status_history ?? []).map((h: any) => h.status));
        const when: Record<string, string> = Object.fromEntries((p.package_status_history ?? []).map((h: any) => [h.status, h.created_at]));
        return (
          <div key={p.id} className="st-pkg">
            <div className="st-pkg-head">
              <div><b>Package {idx + 1} of {pkgs.length}</b><div className="muted small">Sold by {p.shops?.name}</div></div>
              <span className="badge brand">{STATUS_LABEL[p.status] ?? p.status}</span>
            </div>
            <div className="st-pkg-body">
              {(p.order_items ?? []).map((it: any) => (
                <div key={it.id}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                  {it.image_url ? <img src={it.image_url} alt="" style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover' }} /> : <div className="st-skel" style={{ width: 44, height: 44 }} />}
                  <span style={{ flex: 1 }}>{it.quantity} × {it.title}</span><b>{ghs(it.line_total)}</b>
                  {toReview[it.id] && <button className="btn soft sm" onClick={() => setRating(rating === it.id ? null : it.id)}>★ Rate</button>}
                </div>
                {rating === it.id && toReview[it.id] && <ReviewForm item={toReview[it.id]} onCancel={() => setRating(null)} onDone={() => { setRating(null); loadReviewable(); }} />}
                </div>))}
              <div style={{ marginTop: 8 }}>
                {TIMELINE.map((s) => {
                  const done = reached.has(s), now = p.status === s;
                  return (<div key={s} className="st-step"><span className={`st-dot ${now ? 'now' : done ? 'done' : ''}`}>{done && !now ? '✓' : ''}</span>
                    <span style={{ flex: 1, fontWeight: now ? 800 : 400, color: done ? 'var(--text)' : 'var(--muted)' }}>{STATUS_LABEL[s]}</span>
                    {when[s] && <span className="muted small">{dateTime(when[s])}</span>}</div>);
                })}
              </div>
              {pins[p.id] && p.delivery_method === 'rider' && ['assigned', 'dispatched', 'in_transit'].includes(p.status) && (
                <div className="st-pin"><b style={{ fontSize: 14, letterSpacing: 0, color: '#8A5A00' }}>Your delivery code</b><b>{pins[p.id]}</b>
                  <span className="small" style={{ color: '#8A5A00' }}>Tell this code to the rider only when you have your items in your hands. Never share it with anyone else.</span></div>)}
              {(p.courier_name || p.tracking_number) && <div className="st-note teal"><b>Courier: {p.courier_name ?? '—'}</b>{p.tracking_number && <div>Tracking number: {p.tracking_number}</div>}</div>}
              {p.eta_from && <p style={{ color: '#0A5F67', fontWeight: 600 }}>Estimated delivery: {p.eta_from}{p.eta_to ? ` – ${p.eta_to}` : ''}</p>}
              <p className="muted small">Delivery fee {ghs(p.delivery_fee)}</p>
            </div>
          </div>);
      })}
    </>
  );
}
