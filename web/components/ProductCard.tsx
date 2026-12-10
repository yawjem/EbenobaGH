import Link from 'next/link';
import { ghs } from '@/lib/format';
import type { FeedProduct } from '@/lib/server';

export function ProductCard({ p }: { p: FeedProduct }) {
  const off = p.price > 0 ? Math.round((1 - p.display_price / p.price) * 100) : 0;
  return (
    <Link href={`/p/${p.id}`} className="st-card">
      <div className="st-card-img">
        {p.image_url ? <img src={p.image_url} alt={p.title} loading="lazy" /> : <div className="st-noimg">No picture</div>}
        {off > 0 && <span className="st-off">-{off}%</span>}
        {!p.in_stock && <span className="st-sold">Sold out</span>}
      </div>
      <div className="st-card-body">
        <div className="st-card-title">{p.title}</div>
        <div className="st-price">{ghs(p.display_price)}</div>
        {off > 0 && <div className="st-was">{ghs(p.price)}</div>}
        {!!p.rating_count && <div className="st-rate">★ {Number(p.rating_avg ?? 0).toFixed(1)} <span>({p.rating_count})</span></div>}
      </div>
    </Link>
  );
}
export const Grid = ({ items }: { items: FeedProduct[] }) => <div className="st-grid">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;
