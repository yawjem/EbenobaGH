'use client';
// Packing slip: read-only. Print it (or "Save as PDF" from the print window) and tape it to the package.
// A seller cannot edit anything here; a wrong detail is flagged to the admin instead.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Slip, scanUrl, slipAddressLines, slipDate, slipEta } from '@/lib/slip';
import { qrSvg } from '@/lib/qr';

export default function SlipPage() {
  const { id } = useParams<{ id: string }>();
  const [s, setS] = useState<Slip | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase.rpc('packing_slip', { p_package: id });
    if (error) setErr(error.message); else setS(data as Slip);
  };
  useEffect(() => { setFresh(new URLSearchParams(location.search).get('new') === '1'); load(); }, [id]);

  const flag = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('flag_packing_slip', { p_package: id, p_reason: reason });
    setBusy(false);
    if (error) return setErr(error.message);
    setFlagging(false); setReason(''); setMsg('Thank you. Ebenoba GH has been told and will check the order details.'); load();
  };

  if (err && !s) return <div className="st-empty"><h2>Packing slip not available</h2><p>{err}</p><Link className="btn" href="/seller/orders">Back to orders</Link></div>;
  if (!s) return <div className="st-skel" style={{ height: 320 }} />;
  const d = s.deliver_to; const eta = slipEta(s.delivery);

  return (
    <div>
      <div className="slip-tools">
        <Link href="/seller/orders" className="muted">← Orders</Link>
        <h1 style={{ margin: '6px 0 4px' }}>Packing slip</h1>
        {fresh && <div className="st-note ok">Marked as packed. Print this slip and tape it to the package.</div>}
        {msg && <div className="st-note ok">{msg}</div>}
        {err && <div className="st-note err">{err}</div>}
        {s.open_flag && !msg && <div className="st-note">A problem with this slip has been reported and is waiting for Ebenoba GH to review.</div>}
        <div className="sc-actions" style={{ margin: '10px 0 16px' }}>
          <button className="btn" onClick={() => window.print()}>Print slip</button>
          <button className="btn soft" onClick={() => window.print()}>Save as PDF</button>
          <button className="btn ghost" disabled={s.open_flag} onClick={() => { setErr(null); setFlagging(true); }}>Something on this slip is wrong</button>
        </div>
        <p className="muted small">The slip cannot be edited. In the print window choose a printer, or choose “Save as PDF” as the destination to download it.</p>
      </div>

      <div className="slip-print">
        <div className="slip">
          <div className="slip-top"><span>PACKING SLIP</span><span>Package {s.package_index} of {s.package_count}</span></div>
          <div className="slip-head">
            <div style={{ flex: 1, minWidth: 0 }}><div className="slip-label">Order number</div><div className="slip-order">{s.order_number}</div></div>
            <div className="slip-qr"><div dangerouslySetInnerHTML={{ __html: qrSvg(scanUrl(s.package_id)) }} /><div>Scan to open order</div></div>
          </div>
          <div className="slip-row"><div><div className="slip-label">Fulfilled by</div><div className="slip-big">{s.fulfilled_by}</div>{(s.shop_phone || s.shop_city) && <div className="slip-sm">{[s.shop_city, s.shop_phone].filter(Boolean).join(' · ')}</div>}</div>
            <div style={{ textAlign: 'right' }}><div className="slip-label">Order date</div><div className="slip-big">{slipDate(s.placed_at)}</div></div></div>
          <div className="slip-box">
            <div className="slip-label">Deliver to</div>
            <div className="slip-big">{d.recipient_name}</div>
            {d.phone && <div className="slip-phone">{d.phone}</div>}
            {slipAddressLines(d).map((l, i) => <div key={i} className="slip-line">{l}</div>)}
            {d.has_pin && <div className="slip-sm">Map pin saved on the order for the rider.</div>}
          </div>
          <div className="slip-row">
            <div><div className="slip-label">Delivery</div><div className="slip-line">{[s.delivery.method, s.delivery.speed].filter(Boolean).join(' · ')}{s.delivery.courier_name ? ` · ${s.delivery.courier_name}` : ''}</div></div>
            {eta && <div style={{ textAlign: 'right' }}><div className="slip-label">Expected</div><div className="slip-line">{eta}</div></div>}
          </div>
          <table className="slip-items">
            <thead><tr><th style={{ width: 28 }}></th><th>Item</th><th>SKU</th><th style={{ width: 50, textAlign: 'right' }}>Qty</th></tr></thead>
            <tbody>{s.items.map((it, i) => <tr key={i}><td>☐</td><td><b>{it.title}</b>{it.variant ? <div className="slip-sm">{it.variant}</div> : null}</td><td>{it.sku ?? '—'}</td><td style={{ textAlign: 'right' }}><b>{it.qty}</b></td></tr>)}</tbody>
          </table>
          <div className="slip-total">Total items: {s.item_count}</div>
          <div className="slip-foot">Ebenoba GH · shopebenoba.com · Handle with care. Do not open until delivered.</div>
        </div>
      </div>

      {flagging && (
        <div className="sc-modal slip-tools" onClick={() => setFlagging(false)}><div className="st-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, width: '100%' }}>
          <h3 style={{ margin: 0 }}>Report a problem with this slip</h3>
          <p className="muted">The slip itself cannot be changed. Tell Ebenoba GH what is wrong (for example a wrong phone number, quantity or item) and the order will be checked.</p>
          <textarea className="st-input" rows={4} placeholder="What is inaccurate?" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          <div className="sc-actions" style={{ marginTop: 12 }}><button className="btn ghost" onClick={() => setFlagging(false)}>Cancel</button><button className="btn" disabled={busy || reason.trim().length < 3} onClick={flag}>{busy ? 'Sending…' : 'Send to Ebenoba GH'}</button></div>
        </div></div>)}
    </div>
  );
}
