import Link from 'next/link';
import { serverDb, catalog } from '@/lib/server';
import { Grid } from '@/components/ProductCard';
import { Recommended } from '@/components/Recommended';
import { MoreGrid } from '@/components/MoreGrid';

export const revalidate = 60;

export default async function Home() {
  const db = serverDb(); const now = new Date().toISOString();
  const [camp, featured, all, cats] = await Promise.all([
    db.from('campaigns').select('id,name,banner_url').eq('is_active', true).lte('starts_at', now).gte('ends_at', now),
    catalog({ featured: true, limit: 10 }),
    catalog({ limit: 30 }),
    db.from('categories').select('id,name').is('parent_id', null).order('position').limit(16),
  ]);
  const banners = (camp.data ?? []).filter((c: any) => c.banner_url);
  const F = featured.items, A = all.items, N = A.slice(0, 10);
  const empty = !F.length && !N.length && !A.length;

  return (
    <>
      {banners.length > 0 ? (
        <div className="st-hero">{banners.map((b: any) => <Link key={b.id} href={`/campaign/${b.id}`}><img src={b.banner_url} alt={b.name} /></Link>)}</div>
      ) : (
        <div className="st-hero-fallback"><h1>Enjoy 48-hour deliveries on your favourite brands, no need to wait!</h1><p className="st-fine"><Link href="/terms">T&amp;Cs apply</Link></p></div>
      )}

      {(cats.data ?? []).length > 0 && (<>
        <h2 className="st-h2">Shop by category</h2>
        <div className="st-tiles">{(cats.data as any[]).map((c) => <Link key={c.id} href={`/search?cat=${c.id}`} className="st-tile">{c.name}</Link>)}</div>
      </>)}

      <Recommended />
      {F.length > 0 && (<><h2 className="st-h2">Featured</h2><Grid items={F} /></>)}
      {N.length > 0 && (<><h2 className="st-h2">New arrivals <Link href="/search?sort=new">See all</Link></h2><Grid items={N} /></>)}
      {A.length > 0 && (<><h2 className="st-h2">More to explore <Link href="/search">See everything</Link></h2><MoreGrid first={A} /></>)}
      {empty && <div className="st-empty"><h2>Products are coming soon</h2><p>Check back shortly.</p></div>}
    </>
  );
}
