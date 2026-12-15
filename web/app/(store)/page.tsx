import Link from 'next/link';
import { serverDb, catalog } from '@/lib/server';
import { Grid } from '@/components/ProductCard';
import { Recommended } from '@/components/Recommended';
import { MoreGrid } from '@/components/MoreGrid';
import { homeSeed, mixHome } from '@/lib/homeMix';

export const revalidate = 60;

export default async function Home() {
  const db = serverDb(); const now = new Date().toISOString();
  const [camp, featured, all, cats] = await Promise.all([
    db.from('campaigns').select('id,name,banner_url').eq('is_active', true).lte('starts_at', now).gte('ends_at', now),
    catalog({ featured: true, limit: 60 }),
    catalog({ limit: 60 }),
    db.from('categories').select('id,name').is('parent_id', null).order('position').limit(16),
  ]);
  const banners = (camp.data ?? []).filter((c: any) => c.banner_url);
  const roots = (cats.data ?? []) as { id: string; name: string }[];
  const { data: kids } = roots.length ? await db.from('categories').select('id,parent_id').in('parent_id', roots.map((x) => x.id)) : { data: [] as any[] };
  const catRows = await Promise.all(roots.slice(0, 6).map(async (x) => ({
    id: x.id, name: x.name,
    items: (await catalog({ categories: [x.id, ...((kids ?? []) as any[]).filter((y) => y.parent_id === x.id).map((y) => y.id)], limit: 12 })).items,
  })));
  // Rows are mixed so the same product is not repeated everywhere (a few repeats are allowed), and the mix changes daily.
  const A = all.items;
  const m = mixHome({ featuredPool: featured.items as any, newest: A as any, catRows: catRows as any, seed: homeSeed() });
  const empty = !A.length && !featured.items.length;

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
      {m.deals.length > 0 && (<><h2 className="st-h2">🔥 Hot deals</h2><Grid items={m.deals as any} /></>)}
      {m.featured.length > 0 && (<><h2 className="st-h2">Featured</h2><Grid items={m.featured as any} /></>)}
      {m.fresh.length > 0 && (<><h2 className="st-h2">New arrivals <Link href="/search?sort=new">See all</Link></h2><Grid items={m.fresh as any} /></>)}
      {m.topRated.length > 0 && (<><h2 className="st-h2">Top rated by shoppers</h2><Grid items={m.topRated as any} /></>)}
      {m.budget.length > 0 && (<><h2 className="st-h2">Under GH₵100</h2><Grid items={m.budget as any} /></>)}
      {m.categories.map((c) => (<div key={c.id}><h2 className="st-h2">Popular in {c.name} <Link href={`/search?cat=${c.id}`}>See all</Link></h2><Grid items={c.items as any} /></div>))}
      {A.length > 0 && (<><h2 className="st-h2">More to explore <Link href="/search">See everything</Link></h2><MoreGrid first={A} hide={Array.from(m.shownIds)} /></>)}
      {empty && <div className="st-empty"><h2>Products are coming soon</h2><p>Check back shortly.</p></div>}
    </>
  );
}
