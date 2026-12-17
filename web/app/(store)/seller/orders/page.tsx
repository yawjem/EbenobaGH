'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useMyShop } from '@/lib/seller';
import { EvidencePhotos } from '@/components/EvidencePhotos';
import { dateTime, ghs, STATUS_LABEL } from '@/lib/format';

const TABS: [string, string[]][] = [
  ['To pack', ['paid', 'processing']], ['Ready', ['ready', 'assigned']], ['On the way', ['dispatched', 'in_transit', 'awaiting_pickup']], ['Done', ['delivered', 'completed']], ['Returns', []],
];
const REASON: Record<string, string> = { damaged_in_transit: 'Broke in transport', defective: 'Item is defective', wrong_item: 'Wrong item sent', not_as_described: 'Not as described', changed_mind: 'Changed their mind', other: 'Other' };

export default function Orders() {
  const { shop } = useMyShop();
  const router = useRouter();
  const [tab, setTab] = useState(0); const [q, setQ] = useState('');
  const [pkgs, setPkgs] = useState<any[] | null>(null); const [returns, setReturns] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<any>(null); const [reason, setReason] = useState('');

  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'returns') setTab(4); }, []);
  const load = useCallback(async () => {
    if (!shop) return;
    const [p, r] = await Promise.all([
      supabase.from('packages').select('id,order_number,status,subtotal,shop_earnings,ship_to,created_at,courier_name,tracking_number,delivery_method,order_items(title,quantity,variant_label)')
        .eq('shop_id', shop.id).neq('status', 'new').order('created_at', { ascending: false }).limit(200),
      supabase.from('return_requests').select('id,reason,details,status,created_at,seller_due_at,photos,manual_review,packages(order_number),order_items(title,quantity)')
        .eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(100),
    ]);
    setPkgs(p.data ?? []); setReturns(r.data ?? []);
  }, [shop?.id]);
  useEffect(() => {
    load();
    if (!shop) return;
    // new orders appear without refreshing
    const ch = supabase.channel('seller-pkgs-' + shop.id).on('postgres_changes', { event: '*', schema: 'public', table: 'packages', filter: `shop_id=eq.${shop.id}` }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load, shop?.id]);

  const setStatus = async (id: string, status: string) => {
    setBusy(id); setErr(null);
    const { error } = await supabase.from('packages').update({ status }).eq('id', id);
    setBusy(null); if (error) return setErr('Could not update: ' + error.message);
    if (status === 'ready') return router.push(`/seller/orders/${id}/slip?new=1`);   // packed: show the packing slip to print
    load();
  };
  const cancel = (p: any) => { if (confirm('Cancel this package?\n\nUse this only if the items cannot be supplied. The customer will be told, and Ebenoba GH will refund them.')) setStatus(p.id, 'cancelled'); };
  const approve = async (r: any) => {
    setBusy(r.id); setErr(null);
    const { error } = await supabase.from('return_requests').update({ status: 'approved', seller_note: 'Approved' }).eq('id', r.id);
    setBusy(null); if (error) return setErr('Could not update: ' + error.message); load();
  };
  const confirmReject = async () => {
    const r = rejecting; if (!r) return;
    if (!reason.trim()) return setErr('Add a reason. The customer will see why the return is rejected.');
    setRejecting(null); setBusy(r.id); setErr(null);
    const { error } = await supabase.from('return_requests').update({ status: 'rejected', seller_note: reason.trim() }).eq('id', r.id);
    setBusy(null); if (error) return setErr('Could not update: ' + error.message); load();
  };

  const term = q.trim().toLowerCase(); const list = pkgs ?? [];
  const shown = list.filter((p) => (term ? p.order_number?.toLowerCase().includes(term) : TABS[tab][1].includes(p.status)));
  const newReturns = returns.filter((r) => r.status === 'requested').length;

  return (
    <div>
      <h1>Orders</h1>
      <input className="st-input" style={{ maxWidth: 420 }} placeholder="Find by order number, e.g. EB-261106-10000" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="st-filters" style={{ marginTop: 10 }}>
        {TABS.map(([name, st], i) => { const n = st.length ? list.filter((p) => st.includes(p.status)).length : newReturns;
          return <button key={name} className={`st-chip ${tab === i && !term ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => { setTab(i); setQ(''); }}>{name}{n ? ` (${n})` : ''}</button>; })}
      </div>
      {err && <div className="st-note err">{err}</div>}
      {pkgs === null ? <div className="st-skel" style={{ height: 180 }} /> : tab === 4 && !term ? (
        !returns.length ? <div className="st-empty"><h2>No returns</h2><p>When a customer asks to return something, it appears here.</p></div> :
        returns.map((r) => (
          <div key={r.id} className="st-box sc-card">
            <b>{r.packages?.order_number} · {r.order_items?.title ?? 'Item'} × {r.order_items?.quantity ?? 1}</b>
            <div style={{ color: 'var(--deep)', fontWeight: 700, marginTop: 4 }}>{REASON[r.reason] ?? r.reason}</div>
            {r.details ? <div className="muted">{r.details}</div> : null}
            <EvidencePhotos paths={r.photos} />
            {r.status === 'requested' && <div className="muted small">Approve when the photo shows the rider holding the broken item. Reject only when it does not, and say why.</div>}
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Status: {r.status.replace('_', ' ')}{r.status === 'requested' && r.seller_due_at ? ` · reply by ${dateTime(r.seller_due_at)}` : ''}</div>
            {r.status === 'requested' && <div className="sc-actions" style={{ marginTop: 10 }}>
              <button className="btn" disabled={busy === r.id} onClick={() => approve(r)}>Approve</button>
              <button className="btn ghost" disabled={busy === r.id} onClick={() => { setReason(''); setRejecting(r); }}>Reject</button></div>}
          </div>))
      ) : !shown.length ? <div className="st-empty"><p>{term ? 'No order with that number.' : 'Nothing here right now.'}</p></div> : shown.map((p) => (
        <div key={p.id} className="st-box sc-card">
          <div className="sc-split"><b style={{ color: 'var(--navy)' }}>{p.order_number}</b><span className="badge navy">{STATUS_LABEL[p.status] ?? p.status}</span></div>
          <div className="muted" style={{ fontSize: 12 }}>{dateTime(p.created_at)}</div>
          {(p.order_items ?? []).map((it: any, i: number) => <div key={i} style={{ marginTop: 6 }}>{it.quantity} × {it.title}{it.variant_label && it.variant_label !== 'Default' ? ` (${it.variant_label})` : ''}</div>)}
          <div className="sc-split" style={{ marginTop: 8 }}><span className="muted">Deliver to {p.ship_to?.city ?? p.ship_to?.region ?? '—'}</span><b style={{ color: '#17714A' }}>Earns {ghs(p.shop_earnings)}</b></div>
          {p.courier_name ? <div style={{ color: '#0A5F67', fontSize: 12, marginTop: 4 }}>Courier: {p.courier_name}{p.tracking_number ? ` · ${p.tracking_number}` : ''}</div> : null}
          {['paid', 'processing'].includes(p.status) && <div className="sc-actions" style={{ marginTop: 10 }}>
            <button className="btn" disabled={busy === p.id} onClick={() => setStatus(p.id, p.status === 'paid' ? 'processing' : 'ready')}>{p.status === 'paid' ? 'Start packing' : 'Packed — ready to ship'}</button>
            <button className="btn ghost" disabled={busy === p.id} onClick={() => cancel(p)}>Can’t supply</button></div>}
          {['processing', 'ready', 'assigned', 'awaiting_pickup', 'dispatched', 'in_transit'].includes(p.status) && <div style={{ marginTop: 10 }}><Link className="btn soft" href={`/seller/orders/${p.id}/slip`}>Packing slip</Link></div>}
          {p.status === 'ready' && <div style={{ color: '#0A5F67', fontSize: 12, marginTop: 8 }}>Ebenoba GH will assign a rider or courier to collect this package.</div>}
        </div>))}
      {rejecting && (
        <div className="sc-modal" onClick={() => setRejecting(null)}><div className="st-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, width: '100%' }}>
          <h3 style={{ margin: 0 }}>Reject return</h3><p className="muted">The customer will see the reason and can escalate to Ebenoba GH.</p>
          <textarea className="st-input" rows={3} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <div className="sc-actions" style={{ marginTop: 12 }}><button className="btn ghost" onClick={() => setRejecting(null)}>Back</button><button className="btn" onClick={confirmReject}>Reject</button></div>
        </div></div>)}
    </div>
  );
}
