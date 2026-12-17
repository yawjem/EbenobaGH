'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Badge, Empty, PageHeader, dt } from '@/lib/ui';

// Sellers flag a packing slip when a detail on it looks wrong. The slip comes straight from the order,
// so the fix is made on the order (or the buyer's details are checked), then the flag is closed here.
export default function SlipFlags() {
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState('open');
  const [sel, setSel] = useState<any>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    const { data } = await supabase.from('packing_slip_flags')
      .select('*, shops(name,phone), packages(order_id,order_number,status,ship_to), who:profiles!flagged_by(full_name,phone)').order('created_at', { ascending: false }).limit(200);
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const resolve = async () => {
    const { error } = await supabase.rpc('resolve_slip_flag', { p_flag: sel.id, p_note: note });
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: 'Flag closed.' }); setSel(null); setNote(''); load();
  };
  const shown = rows.filter((r) => filter === 'all' || r.status === filter);

  return (
    <>
      <PageHeader title="Packing slip flags" sub="Sellers report these when a detail on a packing slip looks wrong. Check the order, correct it if needed, then close the flag." />
      {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
      <div className="tabs">{['open', 'resolved', 'all'].map((s) => <span key={s} className={`tab ${filter === s ? 'on' : ''}`} onClick={() => setFilter(s)}>{s}</span>)}</div>
      <div className="table-wrap"><table>
        <thead><tr><th>Order</th><th>Shop</th><th>What the seller reported</th><th>Status</th><th>Reported</th><th></th></tr></thead>
        <tbody>{shown.map((f) => (
          <tr key={f.id}><td><b>{f.packages?.order_number}</b></td><td>{f.shops?.name}<div className="muted small">{f.shops?.phone}</div></td><td style={{ maxWidth: 340 }}>{f.reason}</td>
            <td><Badge s={f.status} /></td><td className="muted nowrap">{dt(f.created_at)}</td>
            <td className="nowrap">{f.packages?.order_id && <Link className="btn ghost sm" href={`/admin/orders/${f.packages.order_id}`}>View order</Link>} <button className="btn soft sm" onClick={() => { setSel(f); setNote(f.admin_note ?? ''); }}>{f.status === 'open' ? 'Review' : 'Details'}</button></td></tr>))}</tbody>
      </table>{!shown.length && <Empty text="No flags here." />}</div>

      {sel && (
        <div className="modal-bg" onClick={() => setSel(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
          <h2>{sel.packages?.order_number}</h2>
          <p><b>Reported by {sel.who?.full_name ?? 'seller'} ({sel.shops?.name}):</b><br />{sel.reason}</p>
          <p className="muted small">Delivery details on the order: {sel.packages?.ship_to?.recipient_name}, {sel.packages?.ship_to?.phone}, {[sel.packages?.ship_to?.address_line1, sel.packages?.ship_to?.street, sel.packages?.ship_to?.town, sel.packages?.ship_to?.city, sel.packages?.ship_to?.region].filter(Boolean).join(', ')}</p>
          <div className="field"><label>Note (what was checked or changed)</label><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} disabled={sel.status !== 'open'} /></div>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={() => setSel(null)}>Close</button>{sel.status === 'open' && <button className="btn" onClick={resolve}>Mark as resolved</button>}</div>
        </div></div>)}
    </>
  );
}
