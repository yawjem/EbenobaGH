'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { day, nextPayoutDate, payoutStatusText, PayoutSummary, payoutSummary, toCsv, useMyShop, weekdayName, ymd } from '@/lib/seller';
import { ghs } from '@/lib/format';

export default function Earnings() {
  const { shop } = useMyShop();
  const [sum, setSum] = useState<PayoutSummary | null>(null);
  const [sales, setSales] = useState<any[]>([]); const [payouts, setPayouts] = useState<any[]>([]);
  const [tab, setTab] = useState<'sales' | 'payouts'>('sales'); const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    if (!shop) return;
    const [s, l, p] = await Promise.all([
      payoutSummary(),
      supabase.from('ledger_entries').select('id,entry_type,amount,status,available_at,created_at,note,packages(id,subtotal,commission_pct,commission_amount,shop_earnings,orders(order_number))')
        .eq('shop_id', shop.id).neq('entry_type', 'payout').order('created_at', { ascending: false }).limit(200),
      supabase.from('payouts').select('id,amount,method,status,reference,created_at,paid_at,destination').eq('shop_id', shop.id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(100),
    ]);
    setSum(s); setSales(l.data ?? []); setPayouts(p.data ?? []); setReady(true);
  }, [shop?.id]);
  useEffect(() => { load(); }, [load]);
  if (!shop || !ready) return <div className="st-skel" style={{ height: 240 }} />;

  const next = sum ? nextPayoutDate(sum.weekday) : null;
  const saleStatus = (e: any) => {
    if (e.status === 'void') return 'Cancelled';
    if (e.entry_type !== 'sale_earning') return e.entry_type === 'refund_deduction' ? 'Refund' : 'Adjustment';
    if (e.status === 'pending') return e.available_at ? `Held until ${day(e.available_at)}` : 'Waiting for delivery';
    return 'Ready for payout';
  };
  const exportCsv = () => {
    const rows: unknown[][] = [['Type', 'Date', 'Order', 'Sale (GHS)', 'Commission %', 'Commission (GHS)', 'Earned (GHS)', 'Status']];
    sales.forEach((e) => { const k = e.packages; rows.push([e.entry_type === 'sale_earning' ? 'Sale' : e.entry_type, ymd(e.created_at), k?.orders?.order_number ?? '', k?.subtotal ?? '', k?.commission_pct ?? '', k?.commission_amount ?? '', e.amount, saleStatus(e)]); });
    rows.push([]); rows.push(['Type', 'Date', 'Method', 'Amount (GHS)', 'Status', 'Reference']);
    payouts.forEach((p) => rows.push(['Payout', ymd(p.paid_at ?? p.created_at), p.method === 'bank' ? 'Bank' : 'Mobile money', p.amount, payoutStatusText[p.status]?.text ?? p.status, p.reference ?? '']));
    const url = URL.createObjectURL(new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${shop.name.replace(/[^\w]+/g, '-')}-earnings-${ymd(new Date().toISOString())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const card = (label: string, v: number, cls: string, hint?: string) => <div className={`sc-tile ${cls}`}><b>{ghs(v)}</b>{label}{hint && <small>{hint}</small>}</div>;
  return (
    <div>
      <div className="sc-head"><h1>Earnings and payouts</h1><div className="sc-actions"><Link href="/seller/payout-details" className="btn soft">Payout details</Link><button className="btn ghost" onClick={exportCsv}>Export CSV</button></div></div>
      {sum && !sum.details_ok && <Link href="/seller/payout-details" className="st-note gold" style={{ display: 'block' }}><b>Payout details needed.</b> Payouts cannot be sent until a mobile money or bank account is added.</Link>}
      <div className="sc-tiles">
        {card('Ready to pay out', sum?.ready ?? 0, 'green', next ? `Next payout ${weekdayName(sum!.weekday)} ${day(next.toISOString())}` : undefined)}
        {card('On hold (return period)', sum?.held ?? 0, 'gold')}
        {card('On its way', sum?.in_transit ?? 0, 'navy')}
        {card('Paid so far', sum?.paid ?? 0, '')}
      </div>
      {sum && sum.ready > 0 && sum.ready < sum.minimum && <p className="muted">The smallest payout is {ghs(sum.minimum)}. The balance rolls over until it reaches that.</p>}
      <div className="st-filters" style={{ marginTop: 18 }}>
        {(['sales', 'payouts'] as const).map((t) => <button key={t} className={`st-chip ${tab === t ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setTab(t)}>{t === 'sales' ? 'Sales' : 'Payouts'}</button>)}
      </div>
      {tab === 'sales' ? (
        !sales.length ? <div className="st-empty"><p>Earnings show here once an order is delivered.</p></div> :
        <div className="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead><tbody>
          {sales.map((e) => { const k = e.packages; return (
            <tr key={e.id}><td>{k?.orders?.order_number ?? (e.entry_type === 'sale_earning' ? 'Sale' : 'Adjustment')}
              {e.entry_type === 'sale_earning' && k && <div className="muted" style={{ fontSize: 11 }}>Sale {ghs(k.subtotal)} − commission {ghs(k.commission_amount)} ({Number(k.commission_pct)}%)</div>}</td>
              <td>{day(e.created_at)}</td><td>{saleStatus(e)}</td><td style={{ textAlign: 'right', fontWeight: 700, color: Number(e.amount) < 0 ? 'var(--primary)' : undefined }}>{ghs(e.amount)}</td></tr>); })}
        </tbody></table></div>
      ) : !payouts.length ? <div className="st-empty"><p>No payouts yet. Payouts are sent every {weekdayName(sum?.weekday ?? 3)}.</p></div> : (
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Sent to</th><th>Status</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead><tbody>
          {payouts.map((p) => { const st = payoutStatusText[p.status] ?? { text: p.status, tone: 'wait' }; const d = p.destination; return (
            <tr key={p.id}><td>{day(p.paid_at ?? p.created_at)}</td>
              <td>{d?.method === 'bank' ? `${d.bank ?? 'Bank'} ····${String(d.number ?? '').slice(-4)}` : d ? `${d.network} ····${String(d.number ?? '').slice(-4)}` : ''}</td>
              <td style={{ color: st.tone === 'ok' ? '#17714A' : st.tone === 'bad' ? 'var(--primary)' : '#7A5200', fontWeight: 600 }}>{st.text}</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{ghs(p.amount)}</td></tr>); })}
        </tbody></table></div>)}
    </div>
  );
}
