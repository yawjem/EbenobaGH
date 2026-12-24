'use client';
import { useMaintenance, MAINTENANCE_FALLBACK } from '@/lib/maintenance';
import { MapPinPicker, Pin } from '@/components/MapPinPicker';
import { addressLine, hasPin, startPoint } from '@/lib/address';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useCart } from '@/lib/cart';
import { useRequireSignIn } from '@/lib/guard';
import { ghs, REGIONS, toE164Gh, toLocalGh } from '@/lib/format';
import { countryName } from '@/lib/countries';

type Opt = { method: string; method_label: string; kind: string; speed: string; speed_label: string; fee: number; min_days: number; max_days: number; eta_from?: string; eta_to?: string; available?: boolean; reason?: string | null };
const HINT: Record<string, string> = { ebenoba_rider: 'Ebenoba riders. A delivery code confirms the hand-over.', shaq_express: 'Fast courier service within Ghana.', seamless: 'Courier service within Ghana.', fedex: 'International courier with tracking.' };
const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });
const etaOpt = (o: { min_days: number; max_days: number; eta_from?: string; eta_to?: string }) => o.eta_from && o.eta_to ? (o.eta_from === o.eta_to ? `Arrives ${dayName(o.eta_from)}` : `Arrives ${dayName(o.eta_from)} – ${dayName(o.eta_to)}`) : eta(o.min_days, o.max_days);
const eta = (a: number, b: number) => (b === 0 ? 'Arrives today' : a === b ? `Arrives in ${a} day${a === 1 ? '' : 's'}` : `Arrives in ${a}–${b} days`);

export default function Checkout() {
  const { session, profile, loading } = useRequireSignIn();
  const maint = useMaintenance();
  const paused = maint.on && profile?.role !== 'admin';
  const cart = useCart();
  // "Buy now": ?buy=<variant>&qty=<n> checks out only that product; the rest of the cart is left alone.
  const [buy, setBuy] = useState<{ v: string; q: number } | null>(null);
  useEffect(() => { const q = new URLSearchParams(location.search); const v = q.get('buy'); if (v) setBuy({ v, q: Math.max(1, Math.min(20, parseInt(q.get('qty') ?? '1', 10) || 1)) }); }, []);
  const items = useMemo(() => buy ? cart.items.filter((i) => i.variantId === buy.v).map((i) => ({ ...i, qty: Math.min(buy.q, Math.max(1, i.stock)) })) : cart.items, [cart.items, buy]);
  const subtotal = items.reduce((n, i) => n + i.qty * i.price, 0);
  const ready = cart.ready;
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addrId, setAddrId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [country, setCountry] = useState('GH');
  const [countries, setCountries] = useState<string[]>([]);
  const [f, setF] = useState({ recipient_name: '', phone: '', region: 'Ashanti', city: '', town: '', street: '', address_line1: '', address_line2: '', digital_address: '', region_text: '' });
  const [pin, setPin] = useState<Pin | null>(null);
  const [pinFor, setPinFor] = useState<string | null>(null);   // id of a saved address being pinned
  const [tmpPin, setTmpPin] = useState<Pin | null>(null);
  const [opts, setOpts] = useState<Opt[] | null>(null);
  const [method, setMethod] = useState<string | null>(null);
  const [speed, setSpeed] = useState<string | null>(null);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const intl = country !== 'GH';

  useEffect(() => { setF((x) => ({ ...x, recipient_name: x.recipient_name || profile?.full_name || '', phone: x.phone || toLocalGh(profile?.phone) })); }, [profile?.id]);
  useEffect(() => { supabase.rpc('delivery_countries').then(({ data }) => setCountries(((data as string[]) ?? []).filter((c) => c !== 'GH'))); }, []);

  const loadAddresses = async () => {
    const { data } = await supabase.from('addresses').select('*').order('is_default', { ascending: false });
    setAddresses(data ?? []);
    if (data?.length) setAddrId((cur) => cur ?? data[0].id); else setAdding(true);
  };
  useEffect(() => { if (session) loadAddresses(); }, [session?.user.id]);

  // live delivery prices for THIS cart and address
  const cartKey = items.map((i) => `${i.variantId}:${i.qty}`).join(',');
  useEffect(() => {
    if (!addrId || !session || !items.length) { setOpts([]); return; }
    let live = true; setOpts(null);
    supabase.rpc('delivery_quote', { p_address: addrId, p_items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })) }).then(({ data, error }) => {
      if (!live) return;
      const list: Opt[] = error ? [] : ((data as any[]) ?? []).map((o) => ({ ...o, fee: Number(o.fee) }));
      setOpts(list); setMethod((m) => (m && list.some((o) => o.method === m && o.available !== false) ? m : (list.find((o) => o.available !== false) ?? null)?.method ?? null));
    });
    return () => { live = false; };
  }, [addrId, cartKey, session?.user.id]);

  const methods = useMemo(() => Array.from(new Map((opts ?? []).map((o) => [o.method, o])).values()), [opts]);
  const speeds = useMemo(() => (opts ?? []).filter((o) => o.method === method), [opts, method]);
  useEffect(() => {
    if (!speeds.length) { setSpeed(null); return; }
    setSpeed((s) => (s && speeds.some((o) => o.speed === s) ? s : (speeds.find((o) => o.speed === 'three_days') ?? speeds[0]).speed));
  }, [method, opts]);
  const chosen = speeds.find((o) => o.speed === speed) ?? null;

  const saveAddress = async () => {
    setErr(null);
    if (!f.recipient_name.trim() || !f.phone.trim() || !f.city.trim()) return setErr('Please add the name, phone number and city so the order can be delivered.');
    let phone = f.phone.trim();
    if (!intl) {
      if (!toE164Gh(f.phone)) return setErr('Use a Ghana mobile number, e.g. 024 412 3456. The rider will call it.');
      if (!f.town.trim()) return setErr('Please enter the town or neighbourhood, e.g. Ahodwo or Madina.');
      if (!f.street.trim()) return setErr('Please enter the street name, or the road nearest to the house.');
      if (!f.address_line1.trim()) return setErr('Please enter address line 1: the house or building number and name, e.g. House 12, Blue gate.');
      if (!pin) return setErr('Please pin your location on the map. This is how the rider finds you.');
    }
    else {
      phone = phone.replace(/[^\d+]/g, '');
      if (phone.replace(/\D/g, '').length < 7) return setErr('Include the country code in the phone number, e.g. +44 7700 900123.');
      if (!f.street.trim()) return setErr('Couriers need the full street address.');
    }
    const { region_text, ...rest } = f;
    const { data, error } = await supabase.from('addresses').insert({ ...rest, phone, country_code: country, landmark: rest.address_line2 || null, lat: intl ? null : pin?.lat ?? null, lng: intl ? null : pin?.lng ?? null, pin_accuracy_m: intl ? null : pin?.accuracy ?? null, region: intl ? (region_text || f.city) : f.region, user_id: session!.user.id, is_default: addresses.length === 0 }).select().single();
    if (error) return setErr('Could not save the address: ' + error.message);
    if (!intl && !profile?.phone) await supabase.from('profiles').update({ phone: toE164Gh(f.phone) }).eq('id', session!.user.id);
    setAdding(false); setPin(null); setAddrId(data.id); loadAddresses();
  };

  const pay = async () => {
    setErr(null);
    if (paused) return setErr(maint.message || MAINTENANCE_FALLBACK);
    if (!addrId) return setErr('Choose or add a delivery address first.');
    const sel = addresses.find((a) => a.id === addrId);
    if (sel && sel.country_code === 'GH' && !hasPin(sel)) return setErr('Please pin this address on the map first. The rider needs the exact spot.');
    if (!chosen) return setErr('Pick a delivery method and a delivery time.');
    setBusy(true);
    // The server re-prices the cart, works out delivery per package, creates the order and returns the Paystack payment page.
    const { data, error } = await supabase.functions.invoke('checkout', {
      body: { address_id: addrId, method: chosen.method, speed: chosen.speed, items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })), return_url: `${location.origin}/orders/__ORDER__` },
    });
    if (error || !data?.authorization_url) {
      let m = data?.error as string | undefined;
      if (!m && (error as any)?.context?.json) { try { m = (await (error as any).context.json())?.error; } catch { /* ignore */ } }
      setBusy(false); return setErr(m ?? 'The payment could not be started. Please try again.');
    }
    // The cart is emptied by the server once payment is confirmed, so a cancelled payment loses nothing.
    window.location.href = data.authorization_url;
  };

  if (loading || !session || !ready) return <div className="st-skel" style={{ height: 240 }} />;
  if (!items.length) return <div className="st-empty"><h2>{buy ? 'That item is no longer available' : 'Your cart is empty'}</h2><Link className="btn" href="/">Start shopping</Link></div>;

  return (
    <>
      <h1>Checkout</h1>
      {err && <div className="st-note err" role="alert">{err}</div>}
      <div className="st-two" style={{ marginTop: 10 }}>
        <div>
          <div className="st-box">
            <h2>Delivery address</h2>
            {addresses.map((a) => (
              <div key={a.id}>
                <button className={`st-pick ${addrId === a.id ? 'on' : ''}`} onClick={() => setAddrId(a.id)}>
                  <b>{a.recipient_name} · {a.phone}</b>
                  <div className="muted">{addressLine(a, a.country_code !== 'GH' ? countryName(a.country_code) : null)}</div>
                  {a.address_line2 && <div className="muted small" style={{ fontStyle: 'italic' }}>{a.address_line2}</div>}
                  {a.country_code === 'GH' && hasPin(a) && <div className="small" style={{ color: '#1a6b5a' }}>📍 Pinned on the map</div>}
                </button>
                {a.country_code === 'GH' && !hasPin(a) && pinFor !== a.id && <button className="btn soft sm" style={{ margin: '4px 0 8px' }} onClick={() => { setPinFor(a.id); setTmpPin(null); }}>📍 Pin this address on the map (needed for delivery)</button>}
                {pinFor === a.id && (
                  <div style={{ marginBottom: 10 }}>
                    <MapPinPicker start={startPoint(a.region, a.city)} value={tmpPin} onChange={setTmpPin} />
                    <div style={{ marginTop: 8 }}>
                      <button className="btn sm" disabled={!tmpPin} onClick={async () => { if (!tmpPin) return; const { error } = await supabase.from('addresses').update({ lat: tmpPin.lat, lng: tmpPin.lng, pin_accuracy_m: tmpPin.accuracy ?? null }).eq('id', a.id); if (error) setErr('Could not save the pin: ' + error.message); else { setPinFor(null); loadAddresses(); } }}>Save this pin</button>
                      <button className="btn ghost sm" style={{ marginLeft: 8 }} onClick={() => setPinFor(null)}>Cancel</button>
                    </div>
                  </div>)}
              </div>))}
            {!adding && <button className="btn soft" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>Add a new address</button>}
            {adding && (
              <div className="st-form">
                <label className="muted small">Deliver to</label>
                <select className="st-input" value={country} onChange={(e) => setCountry(e.target.value)}>{['GH', ...countries].map((c) => <option key={c} value={c}>{countryName(c)}</option>)}</select>
                {intl && <div className="st-note teal">International orders are shipped by FedEx. Delivery price depends on weight and speed.</div>}
                <input placeholder="Recipient name" value={f.recipient_name} onChange={(e) => setF({ ...f, recipient_name: e.target.value })} />
                <input placeholder={intl ? 'Phone with country code (e.g. +44 7700 900123)' : 'Phone (e.g. 024 412 3456)'} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                {intl ? <input placeholder="State / province (optional)" value={f.region_text} onChange={(e) => setF({ ...f, region_text: e.target.value })} />
                  : <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>}
                <input placeholder={intl ? 'City' : 'City (e.g. Kumasi)'} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
                {!intl && <input placeholder="Town / neighbourhood (e.g. Ahodwo)" value={f.town} onChange={(e) => setF({ ...f, town: e.target.value })} />}
                <input placeholder={intl ? 'Street address' : 'Street name'} value={f.street} onChange={(e) => setF({ ...f, street: e.target.value })} />
                {!intl && <input placeholder="Address line 1: house / building number and name" value={f.address_line1} onChange={(e) => setF({ ...f, address_line1: e.target.value })} />}
                {!intl && <textarea rows={3} placeholder="Address line 2 (optional): describe where you are, with the nearest landmarks" value={f.address_line2} onChange={(e) => setF({ ...f, address_line2: e.target.value })} />}
                {!intl && <input placeholder="Ghana Post digital address (optional)" value={f.digital_address} onChange={(e) => setF({ ...f, digital_address: e.target.value.toUpperCase() })} />}
                {!intl && <MapPinPicker start={startPoint(f.region, f.city)} value={pin} onChange={setPin} />}
                <div><button className="btn" onClick={saveAddress}>Save address</button>{addresses.length > 0 && <button className="btn ghost" style={{ marginLeft: 8 }} onClick={() => setAdding(false)}>Cancel</button>}</div>
              </div>)}
          </div>

          <div className="st-box" style={{ marginTop: 16 }}>
            <h2>Delivery method</h2>
            {opts === null && <div className="st-skel" style={{ height: 58 }} />}
            {opts !== null && !methods.length && <p className="muted">{addrId ? 'This order cannot be delivered to that address yet. Try another address or country.' : 'Choose an address to see delivery options.'}</p>}
            {methods.map((m) => {
              const cheapest = Math.min(...(opts ?? []).filter((o) => o.method === m.method).map((o) => o.fee));
              const blocked = m.available === false;
              return (
                <div key={m.method}>
                  <button className={`st-pick ${!blocked && method === m.method ? 'on' : ''}`} aria-disabled={blocked} style={blocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                    onClick={() => { if (blocked) setBlockedMsg(m.reason ?? 'This delivery method is unavailable for your order.'); else { setBlockedMsg(null); setMethod(m.method); } }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><b>{m.method_label}</b><span className="muted small">{blocked ? 'Unavailable' : `from ${ghs(cheapest)}`}</span></div>
                    <div className="muted small">{HINT[m.method] ?? ''}</div>
                  </button>
                  {blocked && blockedMsg === (m.reason ?? 'This delivery method is unavailable for your order.') && <div className="st-note err" role="alert">{blockedMsg}</div>}
                </div>);
            })}
            {speeds.length > 0 && (<>
              <h2 style={{ marginTop: 18 }}>Delivery time</h2><p className="muted small" style={{ marginTop: -6 }}>Faster delivery costs more. Slower delivery costs less.</p>
              {speeds.map((o) => (
                <button key={o.speed} className={`st-pick ${speed === o.speed ? 'on' : ''}`} onClick={() => setSpeed(o.speed)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{o.speed_label}</b><b>{ghs(o.fee)}</b></div><div className="muted small">{etaOpt(o)}</div>
                </button>))}
            </>)}
          </div>
        </div>

        <aside className="st-box st-sum">
          <h2>Summary</h2>
          {buy && <p className="muted small" style={{ margin: '0 0 8px' }}>Buying this item only. The rest of the cart is unchanged.</p>}
          {items.map((i) => <div key={i.variantId} className="r small"><span>{i.qty} × {i.title}{i.variantLabel !== 'Default' ? ` (${i.variantLabel})` : ''}</span><span>{ghs(i.qty * i.price)}</span></div>)}
          <div className="r" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}><span>Items ({items.reduce((n, i) => n + i.qty, 0)})</span><b>{ghs(subtotal)}</b></div>
          <div className="r"><span>Delivery{chosen ? ` · ${chosen.method_label}` : ''}</span><b>{chosen ? ghs(chosen.fee) : '—'}</b></div>
          <div className="r t"><span>Total</span><span>{ghs(subtotal + (chosen?.fee ?? 0))}</span></div>
          <p className="muted small">Item prices are confirmed again when you pay, so a price change never surprises you.</p>
          <div className="st-trust">Secure payment with MTN MoMo, Telecel Cash, AT Money or card.</div>
          <p className="muted small" style={{ margin: '8px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><img src="/ase-studio.png" alt="Ase Studio" width={20} height={20} />All payments are temporarily powered by Ase Studio.</p>
          {paused && <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: '#FFF4D6', border: '1px solid #F2B134', color: '#7A4B00', fontSize: 14 }}><b>🛠 Checkout is paused</b><br />{maint.message || MAINTENANCE_FALLBACK}</div>}
          <button className="btn" style={{ width: '100%', marginTop: 14, padding: 14, fontSize: 15 }} disabled={paused || !chosen || busy || items.some((i) => i.stock <= 0)} onClick={pay}>{busy ? 'Opening payment…' : chosen ? `Pay ${ghs(subtotal + chosen.fee)}` : 'Pay now'}</button>
        </aside>
      </div>
    </>
  );
}
