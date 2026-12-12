'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/session';
import { useRequireSignIn } from '@/lib/guard';
import { ShopProvider, useMyShop } from '@/lib/seller';
import Apply from '@/components/seller/Apply';

const NAV: [string, string][] = [
  ['/seller', 'Overview'], ['/seller/products', 'Products'], ['/seller/orders', 'Orders'], ['/seller/reviews', 'Reviews'],
  ['/seller/earnings', 'Earnings'], ['/seller/payout-details', 'Payout details'], ['/seller/profile', 'Shop profile'],
];

function Inner({ children }: { children: React.ReactNode }) {
  const { profile, loading } = useRequireSignIn();
  const { shop, loading: shopLoading } = useMyShop();
  const path = usePathname();
  if (loading || shopLoading || !profile) return <div className="st-skel" style={{ height: 260 }} />;
  if (profile.role !== 'seller' || !shop) return <Apply />;
  return (
    <div className="sc-wrap">
      <nav className="sc-nav" aria-label="Seller centre">
        <div className="sc-shop"><b>{shop.name}</b><span className={shop.status === 'active' ? 'live' : ''}>{shop.status === 'active' ? '● Live' : shop.status === 'suspended' ? '● Suspended' : '● Waiting for approval'}</span></div>
        {NAV.map(([h, n]) => <Link key={h} href={h} className={(h === '/seller' ? path === h : path.startsWith(h)) ? 'on' : ''}>{n}</Link>)}
        <Link href="/seller/smart-add" className="sc-smart">✨ Smart Add</Link>
      </nav>
      <section className="sc-body">{children}</section>
    </div>
  );
}

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  useSession();
  return <ShopProvider><Inner>{children}</Inner></ShopProvider>;
}
