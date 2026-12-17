'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMyShop } from '@/lib/seller';
import { ghs } from '@/lib/format';

export default function Products() {
  const { shop } = useMyShop();
  const [rows, setRows] = useState<any[] | null>(null); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState<Record<string, { review_count: number; unseen: number }>>({});
  const [q, setQ] = useState(''); const [st, setSt] = useState('all'); const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 350); return () => clearTimeout(t); }, [q]);   // search after typing stops
  // 40 at a time, searched and filtered by the database, so a shop with thousands of products stays fast
  const load = async (reset: boolean) => {
    if (!shop) return; setBusy(true);
    let qb = supabase.from('products').select('id,title,price,sale_price,status,created_at,product_media(url,is_primary,position),product_variants(stock_qty,is_active)').eq('shop_id', shop.id)
      .order('created_at', { ascending: false }).order('id', { ascending: false });
    if (st !== 'all') qb = qb.eq('status', st);
    if (term) qb = qb.ilike('title', `%${term.replace(/[%_\\,()]/g, ' ')}%`);
    const from = reset ? 0 : rows?.length ?? 0;
    const { data } = await qb.range(from, from + 39); const got = data ?? [];
    setRows((cur) => (reset || !cur ? got : [...cur, ...got])); setDone(got.length < 40); setBusy(false);
  };
  useEffect(() => { if (shop) supabase.rpc('seller_review_counts', { p_shop: shop.id }).then(({ data }) => setRev(Object.fromEntries(((data as any[]) ?? []).map((x) => [x.product_id, x])))); }, [shop?.id]);
  useEffect(() => { setRows(null); load(true); /* eslint-disable-next-line */ }, [shop?.id, st, term]);
  const shown = rows ?? [];
  return (
    <div>
      <div className="sc-head"><h1>Products</h1><div className="sc-actions"><Link href="/seller/smart-add" className="btn">✨ Smart Add</Link><Link href="/seller/products/new" className="btn soft">Add by hand</Link><Link href="/seller/bulk" className="btn ghost">Upload a spreadsheet</Link></div></div>
      <div className="st-filters">
        <input className="st-input" style={{ maxWidth: 280 }} placeholder="Search your products" value={q} onChange={(e) => setQ(e.target.value)} />
        {[['all', 'All'], ['active', 'Live'], ['draft', 'Hidden'], ['archived', 'Archived']].map(([k, n]) => <button key={k} className={`st-chip ${st === k ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setSt(k)}>{n}</button>)}
      </div>
      {rows === null ? <div className="st-skel" style={{ height: 200 }} /> : !shown.length ? <div className="st-empty"><h2>{term || st !== 'all' ? 'No match' : 'The shelf is empty'}</h2><p>{term || st !== 'all' ? 'Try another search or filter.' : 'Use Smart Add and photograph a product. The listing is drafted automatically.'}</p></div> : (
        <div className="sc-list">
          {shown.map((p) => {
            const m = [...(p.product_media ?? [])].sort((a: any, b: any) => Number(b.is_primary) - Number(a.is_primary) || a.position - b.position)[0];
            const stock = (p.product_variants ?? []).filter((v: any) => v.is_active).reduce((n: number, v: any) => n + v.stock_qty, 0);
            return (
              <div key={p.id} className="sc-itemwrap"><Link href={`/seller/products/${p.id}`} className="sc-item">
                {m ? <img src={m.url} alt="" /> : <span className="sc-noimg">No picture</span>}
                <div className="sc-item-main"><div className="sc-item-title">{p.title}</div>
                  <div><b style={{ color: 'var(--primary)' }}>{ghs(p.sale_price ?? p.price)}</b>{p.sale_price ? <span className="st-was"> {ghs(p.price)}</span> : null}</div>
                  <div className="sc-tags"><span className={`badge ${p.status === 'active' ? 'ok' : 'warn'}`}>{p.status === 'active' ? 'Live' : p.status === 'draft' ? 'Hidden' : 'Archived'}</span>
                    <span className={`badge ${stock === 0 ? 'brand' : stock <= 3 && p.status === 'active' ? 'warn' : 'navy'}`}>{stock === 0 ? 'Out of stock' : `${stock} in stock`}</span></div></div>
              </Link><Link href={`/seller/products/new?clone=${p.id}`} className="sc-dup" title="Make a copy of this product">Duplicate</Link>
                {!!rev[p.id]?.review_count && <Link href={`/seller/reviews?product=${p.id}`} className="sc-dup" style={{ top: 'auto', bottom: 10, background: rev[p.id].unseen ? 'var(--primary)' : 'var(--blush)', color: rev[p.id].unseen ? '#fff' : 'var(--primary)' }}>★ View reviews ({rev[p.id].review_count}){rev[p.id].unseen ? ` · ${rev[p.id].unseen} new` : ''}</Link>}</div>);
          })}
        </div>)}
      {rows && !done && <p style={{ textAlign: 'center', marginTop: 12 }}><button className="btn ghost" disabled={busy} onClick={() => load(false)}>{busy ? 'Loading…' : 'Show more products'}</button></p>}
    </div>
  );
}
