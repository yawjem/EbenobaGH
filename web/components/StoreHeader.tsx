'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useCart } from '@/lib/cart';
import { useSession } from '@/lib/session';

function SearchBox() {
  const router = useRouter(); const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  useEffect(() => { setQ(sp.get('q') ?? ''); }, [sp]);
  return (
    <form className="st-search" onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search'); }} role="search">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />
      <button aria-label="Search">Search</button>
    </form>);
}

export function StoreHeader({ cats }: { cats: { id: string; name: string }[] }) {
  const { count } = useCart();
  const { session, profile } = useSession();
  const router = useRouter();
  const first = (profile?.full_name ?? '').split(' ')[0];
  const staff = profile && ['admin', 'rider'].includes(profile.role);
  return (
    <header className="st-header">
      <div className="st-bar">
        <Link href="/" className="st-logo"><img src="/logo.jpg" alt="Ebenoba GH" /></Link>
        <Suspense fallback={<div className="st-search" />}><SearchBox /></Suspense>
        <nav className="st-actions">
          {session ? (
            <div className="st-menu">
              <button className="st-link" aria-haspopup="true">Hi, {first || 'there'} ▾</button>
              <div className="st-drop">
                <Link href="/account">My account</Link>
                <Link href="/orders">My orders</Link>
                <Link href="/wishlist">Wishlist</Link>
                {profile?.role === 'seller' && <Link href="/seller">My shop</Link>}
                {staff && <Link href={profile!.role === 'admin' ? '/admin' : '/rider'}>{profile!.role === 'admin' ? 'Admin' : 'Rider'} portal</Link>}
                <button onClick={async () => { const { supabase } = await import('@/lib/supabase'); await supabase.auth.signOut(); router.replace('/'); }}>Sign out</button>
              </div>
            </div>
          ) : <Link href="/signin" className="st-link">Sign in</Link>}
          <Link href="/cart" className="st-link st-cart" aria-label={`Cart, ${count} items`}>Cart{count > 0 && <b>{count > 99 ? '99+' : count}</b>}</Link>
        </nav>
      </div>
      {cats.length > 0 && (
        <div className="st-cats"><div className="st-cats-in">
          {cats.map((c) => <Link key={c.id} href={`/search?cat=${c.id}`}>{c.name}</Link>)}
        </div></div>)}
    </header>
  );
}
