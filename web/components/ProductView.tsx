'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { useCart } from '@/lib/cart';
import { track } from '@/lib/track';
import { ghs } from '@/lib/format';
import { DeliveryEstimate } from './DeliveryEstimate';

const SLOT: Record<string, string> = { in_use: 'Out of the box / in use', box: 'In the box' };

export function ProductView({ p, media, variants }: { p: any; media: any[]; variants: any[] }) {
  const router = useRouter();
  const { session } = useSession();
  const cart = useCart();
  const gallery = media.length ? media : [{ id: 'x', url: p.image_url, slot: 'view' }];
  const [pic, setPic] = useState(0);
  const first = variants.find((v) => v.stock_qty > 0) ?? variants[0];
  const [sel, setSel] = useState<string | null>(first?.id ?? null);
  const [qty, setQty] = useState(1);
  const [wished, setWished] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const opened = useRef(Date.now());

  const variant = variants.find((v) => v.id === sel);
  const unit = variant?.price_override ?? p.display_price;
  const off = p.price > 0 ? Math.round((1 - p.display_price / p.price) * 100) : 0;
  const out = !variant || variant.stock_qty <= 0;
  const max = Math.min(variant?.stock_qty ?? 1, 20);

  useEffect(() => { setQty((q) => Math.min(q, Math.max(1, max))); }, [sel]);
  useEffect(() => {
    if (!session) { setWished(false); return; }
    supabase.from('wishlist_items').select('product_id').eq('product_id', p.id).maybeSingle().then(({ data }) => setWished(!!data));
  }, [session?.user.id, p.id]);

  // how long the shopper looked at this product
  useEffect(() => {
    opened.current = Date.now();
    const send = () => { const s = Math.round((Date.now() - opened.current) / 1000); if (s >= 2) track({ event_type: 'view', product_id: p.id, category_id: p.category_id, duration_seconds: Math.min(s, 3600) }); };
    window.addEventListener('pagehide', send);
    return () => { window.removeEventListener('pagehide', send); send(); };
  }, [p.id]);

  const item = () => ({ variantId: variant.id, productId: p.id, title: p.title, variantLabel: variant.label, price: unit, image: p.image_url, stock: variant.stock_qty, shopName: p.shop_name });
  const add = async (then?: 'cart' | 'checkout') => {
    if (!variant || out) return;
    setBusy(true); await cart.add(item(), qty); setBusy(false);
    track({ event_type: 'cart_add', product_id: p.id, category_id: p.category_id });
    if (then === 'cart') router.push('/cart');
    else if (then === 'checkout') { const to = `/checkout?buy=${variant.id}&qty=${qty}`; router.push(session ? to : `/signin?next=${encodeURIComponent(to)}`); }
    else setMsg({ ok: true, text: 'Added to your cart.' });
  };
  const wish = async () => {
    if (!session) return router.push(`/signin?next=/p/${p.id}`);
    if (wished) await supabase.from('wishlist_items').delete().eq('product_id', p.id).eq('user_id', session.user.id);
    else { await supabase.from('wishlist_items').insert({ user_id: session.user.id, product_id: p.id }); track({ event_type: 'wishlist_add', product_id: p.id, category_id: p.category_id }); }
    setWished(!wished);
  };
  const share = async () => {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title: p.title, url }); else { await navigator.clipboard.writeText(url); setMsg({ ok: true, text: 'Link copied.' }); } } catch { /* cancelled */ }
  };

  return (
    <div className="st-product">
      <div>
        <div className="st-gallery-main">
          {gallery[pic]?.url ? <img src={gallery[pic].url} alt={p.title} /> : <span className="muted">No picture</span>}
          {!!SLOT[gallery[pic]?.slot] && <span className="st-slot">{SLOT[gallery[pic].slot]}</span>}
        </div>
        {gallery.length > 1 && <div className="st-thumbs">{gallery.map((g, i) => <button key={g.id} className={i === pic ? 'on' : ''} onClick={() => setPic(i)} aria-label={`Picture ${i + 1}`}><img src={g.url} alt="" /></button>)}</div>}
      </div>

      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <h1 className="st-title" style={{ flex: 1 }}>{p.title}</h1>
          <button className="btn ghost sm" onClick={wish} aria-pressed={wished}>{wished ? '♥ Saved' : '♡ Save'}</button>
          <button className="btn ghost sm" onClick={share}>Share</button>
        </div>
        <div style={{ margin: '10px 0', display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <span className="st-big">{ghs(unit)}</span>
          {off > 0 && <span className="st-was" style={{ fontSize: 15 }}>{ghs(p.price)}</span>}
          {off > 0 && <span className="st-chip on" style={{ padding: '2px 10px' }}>-{off}%</span>}
        </div>
        {!!p.rating_count && <a href="#reviews" className="muted">★ {Number(p.rating_avg).toFixed(1)} ({p.rating_count} review{p.rating_count === 1 ? '' : 's'})</a>}

        <div className="st-box" style={{ marginTop: 14, background: 'var(--navy-soft)', border: 0 }}>
          <span className="muted small">Sold by</span> <b style={{ color: 'var(--navy)' }}>{p.shop_name}</b>{p.shop_rating > 0 && <span> · ★ {Number(p.shop_rating).toFixed(1)}</span>}
        </div>
        <div className="st-trust">Delivery to your door · pay with MoMo or card</div>
        <DeliveryEstimate productId={p.id} />

        {variants.length > 1 && (<>
          <div style={{ fontWeight: 700, marginTop: 18 }}>Options</div>
          <div className="st-opts">{variants.map((v) => <button key={v.id} disabled={v.stock_qty <= 0} className={`st-opt ${sel === v.id ? 'on' : ''}`} onClick={() => setSel(v.id)}>{v.label}</button>)}</div>
        </>)}

        <div style={{ marginTop: 14 }}>
          <span className={`badge ${out ? 'dim' : variant.stock_qty <= 5 ? 'warn' : 'ok'}`}>{out ? 'Out of stock' : variant.stock_qty <= 5 ? `Only ${variant.stock_qty} left` : 'In stock'}</span>
        </div>

        {!out && (
          <div className="st-buyrow">
            <div className="st-qty"><button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Less">−</button><span>{qty}</span><button onClick={() => setQty((q) => Math.min(max, q + 1))} aria-label="More">+</button></div>
            <button className="btn" disabled={busy} onClick={() => add()}>Add to cart</button>
            <button className="btn soft" disabled={busy} onClick={() => add('checkout')}>Buy now</button>
          </div>)}
        {msg && <div className={`st-note ${msg.ok ? 'ok' : 'err'}`}>{msg.text} {msg.ok && msg.text.startsWith('Added') && <a href="/cart" onClick={(e) => { e.preventDefault(); router.push('/cart'); }}>View cart</a>}</div>}

        {!!p.description && <><h2 style={{ marginTop: 24 }}>Description</h2><p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>{p.description}</p></>}
        {p.specs && Object.keys(p.specs).length > 0 && (<><h2 style={{ marginTop: 20 }}>Specifications</h2>
          <table className="st-specs"><tbody>{Object.entries(p.specs).map(([k, v]) => <tr key={k}><td>{k}</td><td>{String(v)}</td></tr>)}</tbody></table></>)}
      </div>
    </div>
  );
}
