'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Badge, Empty, PageHeader, dt, money } from '@/lib/ui';

// Weekly flow: the batch prepares a payout for every shop that is owed enough -> you approve -> Paystack sends it (or you pay by hand and mark it paid).
// Balance per shop = earnings past the return window − payouts already made − payouts still waiting.
const OPEN = ['pending_approval', 'processing', 'failed'];
const STATUS_TEXT: Record<string, string> = { pending_approval: 'Needs your approval', processing: 'Sending…', failed: 'Failed', paid: 'Paid', cancelled: 'Cancelled', pending: 'Pending' };
const where = (d: any) => !d ? '—' : d.method === 'bank' ? `${d.bank ?? 'Bank'} · ${d.number}` : `${d.network} · ${d.number}`;
const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export default function Earnings() {
  const [rows, setRows] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [details, setDetails] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [hand, setHand] = useState<any>(null);
  const [ref, setRef] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const [s, l, p, d] = await Promise.all([
      supabase.from('shops').select('id,name,commission_pct,status'),
      supabase.from('ledger_entries').select('shop_id,entry_type,amount,status'),
      supabase.from('payouts').select('*, shops(name)').order('created_at', { ascending: false }).limit(200),
      supabase.from('shop_payout_details').select('*'),
    ]);
    const all = p.data ?? [];
    setRows((s.data ?? []).map((shop: any) => {
      const mine = (l.data ?? []).filter((e: any) => e.shop_id === shop.id);
      const sum = (f: (e: any) => boolean) => mine.filter(f).reduce((n: number, e: any) => n + Number(e.amount), 0);
      const held = sum((e) => e.entry_type === 'sale_earning' && e.status === 'pending');
      const balance = sum((e) => e.status === 'available') + sum((e) => e.entry_type === 'payout' && e.status !== 'void');
      const reserved = all.filter((x: any) => x.shop_id === shop.id && OPEN.includes(x.status)).reduce((n: number, x: any) => n + Number(x.amount), 0);
      const paid = -sum((e) => e.entry_type === 'payout');
      return { ...shop, held, ready: Math.max(balance - reserved, 0), paid };
    }));
    setPayouts(all);
    setDetails(Object.fromEntries((d.data ?? []).map((x: any) => [x.shop_id, x])));
  };
  useEffect(() => { load(); }, []);

  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const open = payouts.filter((p) => OPEN.includes(p.status));
  const waiting = open.filter((p) => p.status === 'pending_approval');
  const history = payouts.filter((p) => p.status === 'paid').slice(0, 50);

  const prepare = async () => {
    setBusy('batch');
    const { data, error } = await supabase.rpc('admin_create_payout_batch');
    setBusy(null);
    if (error) return say(false, error.message);
    say(true, data ? `Prepared ${data} payout${data === 1 ? '' : 's'}. Check them, then approve.` : 'Nothing to prepare. No shop has enough ready, or their details are incomplete or were changed in the last 48 hours.');
    load();
  };
  const createFor = async (r: any) => {
    setBusy(r.id);
    const { error } = await supabase.rpc('admin_create_payout', { p_shop: r.id });
    setBusy(null);
    if (error) return say(false, error.message);
    say(true, `Prepared a payout for ${r.name}. Approve it below.`); load();
  };
  const send = async (p: any, quiet = false) => {
    setBusy(p.id);
    const { data, error } = await supabase.functions.invoke('payouts', { body: { action: 'send', payout_id: p.id } });
    setBusy(null);
    let j: any = data;
    if (error && (error as any).context?.json) { try { j = await (error as any).context.json(); } catch { /* keep */ } }
    if (!quiet) {
      if (j?.ok) say(true, j.status === 'paid' ? `Sent ${money(p.amount)} to ${p.shops?.name}.` : `Sending ${money(p.amount)} to ${p.shops?.name}. It turns to Paid when Paystack confirms.`);
      else say(false, j?.error ?? error?.message ?? 'Something went wrong.');
      load();
    }
    return !!j?.ok;
  };
  const sendAll = async () => {
    if (!confirm(`Approve and send ${waiting.length} payout${waiting.length === 1 ? '' : 's'} totalling ${money(waiting.reduce((n, p) => n + Number(p.amount), 0))} through Paystack?`)) return;
    let ok = 0;
    for (const p of waiting) if (await send(p, true)) ok++;
    say(ok === waiting.length, `${ok} of ${waiting.length} payouts sent.${ok < waiting.length ? ' Check the failed ones below.' : ''}`); load();
  };
  const approveOne = (p: any) => { if (confirm(`Send ${money(p.amount)} to ${p.shops?.name} (${where(p.destination)}) through Paystack?`)) send(p); };
  const markPaid = async () => {
    setBusy(hand.id);
    const { error } = await supabase.rpc('admin_mark_payout_paid', { p_id: hand.id, p_reference: ref });
    setBusy(null);
    if (error) return say(false, error.message);
    say(true, `Recorded ${money(hand.amount)} paid to ${hand.shops?.name}.`); setHand(null); setRef(''); load();
  };
  const cancel = async (p: any) => {
    if (!confirm(`Cancel this ${money(p.amount)} payout to ${p.shops?.name}? The money goes back to their ready balance.`)) return;
    const { error } = await supabase.rpc('admin_cancel_payout', { p_id: p.id });
    if (error) return say(false, error.message);
    load();
  };
  const csv = () => {
    const lines = [['Shop', 'Method', 'Network or bank', 'Number', 'Account name', 'Amount (GHS)', 'Payout ID']].concat(
      waiting.map((p) => { const d = p.destination ?? {}; return [p.shops?.name, d.method, d.method === 'bank' ? d.bank : d.network, d.number, d.name, Number(p.amount).toFixed(2), p.id]; }));
    const blob = new Blob([lines.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ebenoba-payouts-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const changed = (p: any) => { const d = details[p.shop_id]; const n = p.destination?.number; return !!d && !!n && ![d.momo_number, d.bank_account_number].includes(n); };

  return (
    <>
      <PageHeader title="Earnings & payouts" sub="A payout is prepared every week for each shop that is owed enough. You approve it, and Paystack sends the money.">
        <button className="btn soft" onClick={csv} disabled={!waiting.length}>Download CSV</button>
        <button className="btn" onClick={prepare} disabled={busy === 'batch'}>{busy === 'batch' ? 'Preparing…' : 'Prepare payouts now'}</button>
      </PageHeader>
      {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <h2>Waiting for you {open.length > 0 && <span className="muted">({open.length})</span>}</h2>
        {waiting.length > 1 && <button className="btn" onClick={sendAll} disabled={!!busy}>Approve & send all ({waiting.length})</button>}
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>Prepared</th><th>Shop</th><th>Pay to</th><th className="right">Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{open.map((p) => (
          <tr key={p.id}>
            <td className="muted">{dt(p.created_at)}</td>
            <td><b>{p.shops?.name}</b>{p.source === 'manual' && <div className="muted small">created by hand</div>}</td>
            <td>{where(p.destination)}<div className="muted small">{p.destination?.name}</div>{changed(p) && <div className="small" style={{ color: 'var(--primary)' }}>⚠ Seller changed their details since. This payout still uses the old ones.</div>}</td>
            <td className="right"><b>{money(p.amount)}</b></td>
            <td><Badge s={p.status === 'pending_approval' ? 'pending' : p.status} text={STATUS_TEXT[p.status]} />{!!p.failure_reason && <div className="muted small" style={{ maxWidth: 260 }}>{p.failure_reason}</div>}</td>
            <td className="right" style={{ whiteSpace: 'nowrap' }}>
              {p.status !== 'processing' ? (<>
                <button className="btn sm" disabled={!!busy} onClick={() => approveOne(p)}>{busy === p.id ? 'Sending…' : p.status === 'failed' ? 'Retry' : 'Approve & send'}</button>{' '}
                <button className="btn soft sm" disabled={!!busy} onClick={() => { setHand(p); setRef(''); }}>Paid by hand</button>{' '}
                <button className="btn ghost sm" disabled={!!busy} onClick={() => cancel(p)}>Cancel</button>
              </>) : (<>
                <button className="btn soft sm" onClick={() => { setHand(p); setRef(''); }} title="Only if you checked Paystack and it was sent">Mark paid</button>
              </>)}
            </td>
          </tr>))}</tbody>
      </table>{!open.length && <Empty text="Nothing waiting. Click “Prepare payouts now”, or wait for the weekly batch." />}</div>

      <h2 style={{ marginTop: 28 }}>Balances</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>Shop</th><th>Commission</th><th>Payout details</th><th className="right">On hold</th><th className="right">Ready to pay out</th><th className="right">Paid so far</th><th></th></tr></thead>
        <tbody>{rows.map((r) => {
          const d = details[r.id]; const ok = d?.payout_method && (d.payout_method === 'momo' ? d.momo_number && d.account_name : d.bank_code && d.bank_account_number && d.account_name);
          const hasOpen = open.some((p) => p.shop_id === r.id);
          return (
            <tr key={r.id}><td><b>{r.name}</b></td><td>{Number(r.commission_pct)}%</td>
              <td>{ok ? <span className="muted small">{d.payout_method === 'momo' ? `${d.momo_network} ${d.momo_number}` : `${d.bank_name} ${d.bank_account_number}`}</span> : <Badge s="pending" text="Not set" />}</td>
              <td className="right">{money(r.held)}</td>
              <td className="right"><b style={{ color: r.ready > 0 ? 'var(--primary)' : undefined }}>{money(r.ready)}</b></td><td className="right">{money(r.paid)}</td>
              <td className="right"><button className="btn soft sm" disabled={r.ready <= 0 || !ok || hasOpen || busy === r.id} onClick={() => createFor(r)}>Create payout</button></td></tr>);
        })}</tbody>
      </table>{!rows.length && <Empty text="No shops yet." />}</div>

      <h2 style={{ marginTop: 28 }}>Paid</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>Date</th><th>Shop</th><th>Method</th><th>Reference</th><th className="right">Amount</th></tr></thead>
        <tbody>{history.map((p) => <tr key={p.id}><td className="muted">{dt(p.paid_at ?? p.created_at)}</td><td>{p.shops?.name}</td><td>{p.method}</td><td className="muted small">{p.reference}</td><td className="right">{money(p.amount)}</td></tr>)}</tbody>
      </table>{!history.length && <Empty text="No payouts made yet." />}</div>

      {hand && (
        <div className="modal-bg" onClick={() => setHand(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>Mark as paid</h2>
          <p className="muted">Use this when you sent <b>{money(hand.amount)}</b> to <b>{hand.shops?.name}</b> yourself ({where(hand.destination)}). It only records it; it does not send money.</p>
          <div className="field"><label>Transaction reference (optional)</label><input value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => setHand(null)}>Cancel</button><button className="btn" disabled={busy === hand.id} onClick={markPaid}>Mark as paid</button></div>
        </div></div>)}
    </>
  );
}
