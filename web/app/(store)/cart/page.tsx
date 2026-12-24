'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useSession } from '@/lib/session';
import { ghs } from '@/lib/format';
import { useMaintenance, MAINTENANCE_FALLBACK } from '@/lib/maintenance';

export default function CartPage() {
  const { items, subtotal, ready, setQty, remove } = useCart();
  const { session } = useSession();
  const router = useRouter();
  const maint = useMaintenance();
  if (!ready) return <div className="st-skel" style={{ height: 220 }} />;
  if (!items.length) return <div className="st-empty"><h2>Your cart is empty</h2><p>Find something you love and add it to your cart.</p><Link className="btn" href="/">Start shopping</Link></div>;
  const blocked = items.some((i) => i.stock <= 0);
  return (
    <>
      <h1>Your cart</h1>
      {maint.on && <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: '#FFF4D6', border: '1px solid #F2B134', color: '#7A4B00', fontSize: 14 }}><b>🛠 Checkout is paused</b><br />{maint.message || MAINTENANCE_FALLBACK}</div>}
      <div className="st-two" style={{ marginTop: 14 }}>
        <div className="st-box">
          {items.map((i) => (
            <div key={i.variantId} className="st-line">
              <Link href={`/p/${i.productId}`}>{i.image ? <img src={i.image} alt="" /> : <div className="st-skel" style={{ width: 84, height: 84 }} />}</Link>
              <div className="st-line-main">
                <Link href={`/p/${i.productId}`} className="st-line-title" style={{ color: 'var(--text)' }}>{i.title}</Link>
                {i.variantLabel !== 'Default' && <div className="muted small">{i.variantLabel}</div>}
                <div className="muted small">Sold by {i.shopName}</div>
                {i.stock <= 0 && <div className="small" style={{ color: 'var(--primary)', fontWeight: 700 }}>Out of stock. Remove it to continue.</div>}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 8 }}>
                  <div className="st-qty"><button onClick={() => setQty(i.variantId, i.qty - 1)} aria-label="Less">−</button><span>{i.qty}</span><button onClick={() => setQty(i.variantId, i.qty + 1)} aria-label="More">+</button></div>
                  <button className="st-link" style={{ color: 'var(--muted)', fontWeight: 500 }} onClick={() => remove(i.variantId)}>Remove</button>
                </div>
              </div>
              <div className="st-line-end">{ghs(i.price * i.qty)}<div className="muted small" style={{ fontWeight: 400 }}>{ghs(i.price)} each</div></div>
            </div>))}
        </div>
        <aside className="st-box st-sum">
          <h2>Summary</h2>
          <div className="r"><span>Subtotal</span><b>{ghs(subtotal)}</b></div>
          <div className="st-trust">You choose the delivery method and time at checkout.</div>
          <button className="btn big-btn" style={{ width: '100%', marginTop: 14, padding: 14 }} disabled={blocked}
            onClick={() => router.push(session ? '/checkout' : '/signin?next=/checkout')}>{session ? 'Checkout' : 'Sign in to checkout'}</button>
          {!session && <p className="muted small" style={{ textAlign: 'center' }}>Your cart is kept when you sign in.</p>}
        </aside>
      </div>
    </>
  );
}
