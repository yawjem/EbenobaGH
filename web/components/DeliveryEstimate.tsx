'use client';
// "Delivery to Kumasi: Mon 14 – Tue 15 Dec, from GH₵26". Signed-in shoppers use their default address; guests pick a place (remembered on this device).
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { ghs, REGIONS } from '@/lib/format';

const KEY = 'eb_loc';
const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });
type Loc = { region: string; city: string };

export function DeliveryEstimate({ productId }: { productId: string }) {
  const { session, loading } = useSession();
  const [loc, setLoc] = useState<Loc | null>(null); const [editing, setEditing] = useState(false); const [draft, setDraft] = useState<Loc>({ region: 'Greater Accra', city: '' });
  const [est, setEst] = useState<any>(undefined);

  useEffect(() => {
    if (loading) return;
    (async () => {
      if (session) {
        const { data } = await supabase.from('addresses').select('region,city,country_code').eq('user_id', session.user.id).eq('country_code', 'GH').order('is_default', { ascending: false }).limit(1).maybeSingle();
        if (data?.region) return setLoc({ region: data.region, city: data.city ?? '' });
      }
      try { const s = localStorage.getItem(KEY); if (s) { const v = JSON.parse(s); if (v?.region) return setLoc(v); } } catch { /* ignore */ }
      setLoc(null); setEst(null);
    })();
  }, [session?.user.id, loading]);

  useEffect(() => {
    if (!loc) return; let alive = true; setEst(undefined);
    supabase.rpc('product_delivery_estimate', { p_product: productId, p_region: loc.region, p_city: loc.city || null }).then(({ data }) => { if (alive) setEst(data ?? null); });
    return () => { alive = false; };
  }, [loc?.region, loc?.city, productId]);

  const save = () => { const v = { region: draft.region, city: draft.city.trim() }; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } setLoc(v); setEditing(false); };
  const place = loc ? (loc.city ? `${loc.city}, ${loc.region}` : loc.region) : '';

  return (
    <div className="st-box" style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
        <b>Delivery{place ? ` to ${place}` : ''}</b>
        <button className="sc-linkbtn" style={{ padding: 0 }} onClick={() => { setDraft(loc ?? { region: 'Greater Accra', city: '' }); setEditing(!editing); }}>{loc ? 'Change' : 'Choose where'}</button>
      </div>
      {editing && (
        <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
          <select className="st-input" value={draft.region} onChange={(e) => setDraft({ ...draft, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
          <input className="st-input" placeholder="Town / city (e.g. Kumasi)" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} />
          <button className="btn sm" onClick={save}>Show delivery time</button>
        </div>)}
      {!editing && (!loc ? <p className="muted small" style={{ margin: '6px 0 0' }}>Choose a location to see when it can arrive and what delivery costs.</p>
        : est === undefined ? <div className="st-skel" style={{ height: 36, marginTop: 8 }} />
        : est?.in_stock === false ? <p className="muted small" style={{ margin: '6px 0 0' }}>Currently out of stock.</p>
        : !est || est.deliverable === false ? <p className="muted small" style={{ margin: '6px 0 0' }}>Delivery to this location is not available for this item yet.</p>
        : (<div style={{ marginTop: 6 }}>
            <div style={{ color: '#0A5F67', fontWeight: 700 }}>{est.eta_from === est.eta_to ? `Arrives ${dayName(est.eta_from)}` : `Arrives ${dayName(est.eta_from)} – ${dayName(est.eta_to)}`}</div>
            <div className="muted small">{est.method_label} · {est.speed_label} · delivery from {ghs(est.cheapest_fee)}. The exact fee and date are confirmed at checkout.</div>
          </div>))}
    </div>
  );
}
