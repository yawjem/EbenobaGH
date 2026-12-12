import Link from 'next/link';
import type { Metadata } from 'next';
import { serverDb, catalog } from '@/lib/server';
import { searchTerm } from '@/lib/format';
import { Grid } from '@/components/ProductCard';
import { SearchTracker } from '@/components/SearchTracker';

const PAGE = 30; const MAX_PAGE = 100;   // deep pages are never needed: people refine the search instead
type SP = { q?: string; cat?: string; sort?: string; stock?: string; page?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const { q } = await searchParams;
  return { title: q ? `“${q}”` : 'All products', robots: q ? { index: false } : undefined };
}

export default async function Search({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const db = serverDb();
  const q = searchTerm(sp.q ?? ''); const sort = ['new', 'low', 'high'].includes(sp.sort ?? '') ? sp.sort! : 'new';
  const page = Math.min(MAX_PAGE, Math.max(1, parseInt(sp.page ?? '1', 10) || 1));
  const cat = /^[0-9a-f-]{36}$/i.test(sp.cat ?? '') ? sp.cat! : null;
  const stock = sp.stock === '1';

  const { data: cats } = await db.from('categories').select('id,name,parent_id').order('position');
  const parents = (cats ?? []).filter((c: any) => !c.parent_id);
  const current = (cats ?? []).find((c: any) => c.id === cat);

  const ids = cat ? [cat, ...(cats ?? []).filter((c: any) => c.parent_id === cat).map((c: any) => c.id)] : null;
  const { items, total: count } = await catalog({ q: q || null, categories: ids, inStock: stock, sort, limit: PAGE, offset: (page - 1) * PAGE, count: true });
  const pages = Math.min(MAX_PAGE, Math.max(1, Math.ceil((count ?? 0) / PAGE)));

  const href = (o: Partial<SP>) => {
    const p = new URLSearchParams(); const m = { q: sp.q, cat: sp.cat, sort: sp.sort, stock: sp.stock, ...o } as any;
    for (const k of ['q', 'cat', 'sort', 'stock', 'page']) if (m[k] && !(k === 'page' && m[k] === '1')) p.set(k, String(m[k]));
    const s = p.toString(); return '/search' + (s ? `?${s}` : '');
  };

  return (
    <>
      <h1 style={{ marginBottom: 4 }}>{q ? `Results for “${q}”` : current ? (current as any).name : 'All products'}</h1>
      <p className="muted">{count ?? 0} product{count === 1 ? '' : 's'}</p>
      <div className="st-filters">
        <Link className={`st-chip ${!cat ? 'on' : ''}`} href={href({ cat: undefined, page: '1' })}>All</Link>
        {parents.map((c: any) => <Link key={c.id} className={`st-chip ${cat === c.id ? 'on' : ''}`} href={href({ cat: c.id, page: '1' })}>{c.name}</Link>)}
      </div>
      <div className="st-filters">
        {[['new', 'Newest'], ['low', 'Price: low to high'], ['high', 'Price: high to low']].map(([k, l]) => <Link key={k} className={`st-chip ${sort === k ? 'on' : ''}`} href={href({ sort: k, page: '1' })}>{l}</Link>)}
        <Link className={`st-chip ${stock ? 'on' : ''}`} href={href({ stock: stock ? undefined : '1', page: '1' })}>In stock only</Link>
      </div>
      {items.length ? <Grid items={items} /> : <div className="st-empty"><h2>Nothing found</h2><p>Try another word, or pick a category.</p></div>}
      {pages > 1 && (
        <div className="st-pager">
          {page > 1 && <Link className="btn ghost" href={href({ page: String(page - 1) })}>← Previous</Link>}
          <span className="muted" style={{ alignSelf: 'center' }}>Page {page} of {pages}</span>
          {page < pages && <Link className="btn" href={href({ page: String(page + 1) })}>Next →</Link>}
        </div>)}
      {q.length > 2 && <SearchTracker q={q} />}
    </>
  );
}
