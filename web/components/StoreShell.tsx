'use client';
import Link from 'next/link';
import { SessionProvider } from '@/lib/session';
import { CartProvider } from '@/lib/cart';
import { StoreHeader } from './StoreHeader';
import { ConsentBanner } from './ConsentBanner';
import { AppBanner } from './AppBanner';

export function StoreShell({ cats, hasApp, children }: { cats: { id: string; name: string }[]; hasApp?: boolean; children: React.ReactNode }) {
  return (
    <SessionProvider><CartProvider>
      <AppBanner show={!!hasApp} />
      <StoreHeader cats={cats} />
      <main className="st-main">{children}</main>
      <footer className="st-footer"><div className="st-footer-in">
        <div><b>Ebenoba GH</b><p>Shop from trusted sellers across Ghana. Pay with mobile money or card. Delivered to your door.</p></div>
        <div><b>Help</b><Link href="/orders">Track an order</Link><Link href="/account">My account</Link><Link href="/download">Get the Android app</Link><Link href="/terms">Terms and conditions</Link><Link href="/privacy">Privacy policy</Link></div>
        <div><b>Sell on Ebenoba GH</b><Link href="/seller">Seller centre</Link></div>
        <p className="st-copy">© {new Date().getFullYear()} Ebenoba GH</p>
      </div></footer>
      <ConsentBanner />
    </CartProvider></SessionProvider>
  );
}
