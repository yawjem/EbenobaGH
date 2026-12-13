'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Badge, Empty, PageHeader, dt, money } from '@/lib/ui';
import { EvidencePhotos } from '@/components/EvidencePhotos';

const STATUSES = ['requested', 'approved', 'rejected', 'escalated', 'item_returning', 'received', 'refunded', 'closed'];
const EDITABLE = STATUSES.filter((s) => s !== 'refunded');
const REFUNDABLE = ['approved', 'item_returning', 'received', 'escalated'];

export default function Returns() {
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState('open');
  const [sel, setSel] = useState<any>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const { data } = await supabase.from('return_requests')
      .select('*, shops(name), buyer:profiles!buyer_id(full_name,phone), rider:profiles!rider_id(full_name,phone), packages(order_number), order_items(title,quantity,line_total)').order('created_at', { ascending: false }).limit(200);
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const shown = rows.filter((r) => filter === 'all' ? true : filter === 'open' ? !['refunded', 'closed', 'rejected'].includes(r.status) : r.status === filter);

  const save = async () => {
    const { error } = await supabase.from('return_requests').update({
      status: sel.status, admin_note: sel.admin_note || null,       return_shipping_paid_by: sel.return_shipping_paid_by || null,
    }).eq('id', sel.id);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: 'Return updated.' }); setSel(null); load();
  };

  return (
    <>
      <PageHeader title="Returns" sub="Sellers answer within 48 hours; rejected requests can be escalated to you." />
      {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
      <div className="tabs">{['open', 'all', ...STATUSES].map((s) => <span key={s} className={`tab ${filter === s ? 'on' : ''}`} onClick={() => setFilter(s)}>{s.replace('_', ' ')}</span>)}</div>
      <div className="table-wrap"><table>
        <thead><tr><th>Order</th><th>Item</th><th>Shop</th><th>Customer</th><th>Reason</th><th>Status</th><th>Opened</th><th></th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.id}>
            <td><b>{r.packages?.order_number}</b></td><td>{r.order_items ? `${r.order_items.quantity} × ${r.order_items.title}` : 'Whole package'}</td>
            <td>{r.shops?.name}</td><td>{r.buyer?.full_name}<div className="muted small">{r.buyer?.phone}</div></td>
            <td>{r.reason === 'damaged_in_transit' ? 'Broke in transport' : r.reason.replace('_', ' ')}{r.manual_review && <div><span className="badge" style={{ background: '#fde8e8', color: '#a00' }}>Needs a person to check the photo</span></div>}{r.details && <div className="muted small">{r.details}</div>}</td>
            <td><Badge s={r.status} /></td><td className="muted nowrap">{dt(r.created_at)}</td>
            <td><button className="btn soft sm" onClick={() => setSel({ ...r })}>Review</button></td>
          </tr>))}</tbody>
      </table>{!shown.length && <Empty text="No returns here." />}</div>

      {sel && (
        <div className="modal-bg" onClick={() => setSel(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>Return · {sel.packages?.order_number}</h2>
          <p className="muted">{sel.reason === 'damaged_in_transit' ? 'Broke in transport' : sel.reason.replace('_', ' ')} — {sel.details || 'no details'}</p>
          {sel.seller_note && <div className="notice err">Seller said: {sel.seller_note}</div>}
          <EvidencePhotos paths={sel.photos} />
          <p className="small muted">Rider: {sel.rider?.full_name ?? 'not recorded'}{sel.rider?.phone ? ` (${sel.rider.phone})` : ''}{sel.reported_before_delivery ? ' · reported while the rider was still delivering' : ''}</p>
          {sel.photo_check && !sel.photo_check.unavailable && <p className="small muted">Automatic check: face {sel.photo_check.face_clearly_visible ? 'clear' : 'NOT clear'} · item {sel.photo_check.holding_item ? 'held' : 'NOT held'} · damage {sel.photo_check.item_appears_damaged ? 'visible' : 'NOT visible'}{sel.photo_check.notes ? ` — ${sel.photo_check.notes}` : ''}</p>}
          {sel.photo_check?.unavailable && <p className="small muted">The automatic check could not run: look at the photo yourself. A valid photo shows the rider holding the broken item with the rider's face clearly visible.</p>}
          <div className="grid g2">
            <div className="field"><label>Status</label><select value={sel.status} onChange={(e) => setSel({ ...sel, status: e.target.value })}>{(sel.status === 'refunded' ? STATUSES : EDITABLE).map((s) => <option key={s} value={s} disabled={s === 'refunded' && sel.status !== 'refunded'}>{s.replace('_', ' ')}</option>)}</select></div>
            <div className="field"><label>Refund amount (GH₵)</label><input type="number" disabled value={sel.refund_amount ?? ''} placeholder="Set when refunding" /></div>
          </div>
          <RefundPanel ret={sel} onDone={(t: string) => { setMsg({ ok: true, text: t }); setSel(null); load(); }} />
          <div className="field"><label>Who pays return shipping</label><select value={sel.return_shipping_paid_by ?? ''} onChange={(e) => setSel({ ...sel, return_shipping_paid_by: e.target.value })}>
            <option value="">—</option><option value="seller">Seller (their fault)</option><option value="buyer">Buyer (changed mind)</option><option value="platform">Ebenoba GH</option></select></div>
          <div className="field"><label>Admin note</label><textarea rows={3} value={sel.admin_note ?? ''} onChange={(e) => setSel({ ...sel, admin_note: e.target.value })} /></div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => setSel(null)}>Cancel</button><button className="btn" onClick={save}>Save</button></div>
        </div></div>)}
    </>
  );
}

function RefundPanel({ ret, onDone }: { ret: any; onDone: (t: string) => void }) {
  const [ctx, setCtx] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [bearer, setBearer] = useState('platform');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const reload = async () => {
    const { data, error } = await supabase.rpc('admin_refund_context', { p_return: ret.id });
    if (error) return setErr(error.message);
    setCtx(data); setAmount(String(data?.suggested ?? ''));
  };
  useEffect(() => { reload(); }, [ret.id]);

  const fn = async (body: any) => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.functions.invoke('refunds', { body });
    setBusy(false);
    let d: any = data;
    if (error) { try { d = await (error as any).context.json(); } catch { d = { error: error.message }; } }
    return d;
  };
  const send = async () => {
    if (!confirm(`Send GH₵ ${Number(amount).toFixed(2)} back to the customer through Paystack? This cannot be undone.`)) return;
    const d = await fn({ action: 'send', return_id: ret.id, amount: Number(amount), bearer, note: note || undefined });
    if (d?.ok) return onDone(d.status === 'succeeded' ? 'Refund paid. The customer has been notified.' : 'Refund sent to Paystack. It is processing and the customer is notified once it completes.');
    setErr(d?.error ?? d?.message ?? 'The refund could not be sent.'); reload();
  };
  const sync = async (id: string) => {
    const d = await fn({ action: 'sync', refund_id: id });
    if (d?.ok === false || d?.error) setErr(d.error ?? 'Could not check the status.');
    reload();
  };
  const manual = async () => {
    if (!confirm('Only use this after the refund has already been paid from the Paystack dashboard. Continue?')) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_record_manual_refund', { p_return: ret.id, p_amount: Number(amount), p_bearer: bearer, p_note: note || null });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone('Refund recorded as paid.');
  };
  const settle = async (id: string, ok: boolean) => {
    const { error } = await supabase.rpc('admin_settle_refund', { p_refund: id, p_ok: ok, p_note: null });
    if (error) return setErr(error.message);
    onDone(ok ? 'Refund marked as paid.' : 'Refund marked as failed. Another attempt can now be made.');
  };

  if (!ctx) return err ? <div className="notice err">{err}</div> : null;
  const live = (ctx.refunds ?? []).find((r: any) => ['processing', 'needs_attention', 'succeeded'].includes(r.status));
  const canSend = REFUNDABLE.includes(ret.status) && !live && ctx.paid;
  return (
    <div className="card" style={{ margin: '12px 0', padding: 12 }}>
      <h3 style={{ marginTop: 0 }}>Refund to customer</h3>
      {err && <div className="notice err">{err}</div>}
      <p className="small muted">Paid online: {ctx.paid ? 'yes' : 'no'} · Most that can be refunded: {money(ctx.max_refundable)} · Already refunded: {money(ctx.already_refunded)}</p>
      {(ctx.refunds ?? []).map((r: any) => (
        <div key={r.id} className="small" style={{ borderTop: '1px solid #eee', padding: '6px 0' }}>
          <b>{money(r.amount)}</b> · {r.status.replace('_', ' ')}{r.paystack_status ? ` (Paystack: ${r.paystack_status})` : ''} · {dt(r.created_at)}
          {r.failure_reason && <div className="muted">{r.failure_reason}</div>}
          {r.expected_at && r.status === 'processing' && <div className="muted">Expected by {dt(r.expected_at)}. Banks can take up to 10 working days.</div>}
          {r.status === 'needs_attention' && <div className="muted">Paystack needs the customer's bank details. Complete this refund in the Paystack dashboard, then mark it below.</div>}
          {['processing', 'needs_attention'].includes(r.status) && (
            <div className="row" style={{ gap: 6, marginTop: 4 }}>
              <button className="btn soft sm" disabled={busy} onClick={() => sync(r.id)}>Check status</button>
              <button className="btn soft sm" onClick={() => settle(r.id, true)}>Mark as paid</button>
              <button className="btn soft sm" onClick={() => settle(r.id, false)}>Mark as failed</button>
            </div>)}
        </div>))}
      {canSend && (
        <>
          <div className="grid g2">
            <div className="field"><label>Amount (GH₵)</label><input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="field"><label>Who bears the cost</label><select value={bearer} onChange={(e) => setBearer(e.target.value)}>
              <option value="platform">Ebenoba GH</option><option value="seller">Seller (deducted from their earnings)</option></select></div>
          </div>
          <div className="field"><label>Note (optional)</label><input value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={busy || !(Number(amount) > 0)} onClick={send}>{busy ? 'Sending…' : 'Refund customer via Paystack'}</button>
            <button className="btn ghost sm" disabled={busy || !(Number(amount) > 0)} onClick={manual}>Already paid in Paystack dashboard</button>
          </div>
        </>)}
      {!canSend && !live && <p className="small muted">{!ctx.paid ? 'This order was not paid online, so there is nothing to refund through Paystack.' : 'A refund can be sent once the return is approved.'}</p>}
    </div>
  );
}
