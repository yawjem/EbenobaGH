'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMyShop } from '@/lib/seller';
import { ghs } from '@/lib/format';

export default function Products() {
  const { shop } = useMyShop();
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState(''); const [st, setSt] = useState('all');
  useEffect(() => {
    if (!shop) return;
    supabase.from('products').select('id,title,price,sale_price,status,product_media(url,is_primary,position),product_variants(stock_qty,is_active)')
      .eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(500).then(({ data }) => setRows(data ?? []));
  }, [shop?.id]);
  const shown = (rows ?? []).filter((p) => (st === 'all' || p.status === st) && p.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <div className="sc-head"><h1>Products</h1><div className="sc-actions"><Link href="/seller/smart-add" className="btn">✨ Smart Add</Link><Link href="/seller/products/new" className="btn soft">Add by hand</Link><Link href="/seller/bulk" className="btn ghost">Upload a spreadsheet</Link></div></div>
      <div className="st-filters">
        <input className="st-input" style={{ maxWidth: 280 }} placeholder="Search your products" value={q} onChange={(e) => setQ(e.target.value)} />
        {[['all', 'All'], ['active', 'Live'], ['draft', 'Hidden'], ['archived', 'Archived']].map(([k, n]) => <button key={k} className={`st-chip ${st === k ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setSt(k)}>{n}</button>)}
      </div>
      {rows === null ? <div className="st-skel" style={{ height: 200 }} /> : !shown.length ? <div className="st-empty"><h2>{rows.length ? 'No match' : 'The shelf is empty'}</h2><p>{rows.length ? 'Try another search.' : 'Use Smart Add and photograph a product. The listing is drafted automatically.'}</p></div> : (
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
              </Link><Link href={`/seller/products/new?clone=${p.id}`} className="sc-dup" title="Make a copy of this product">Duplicate</Link></div>);
          })}
        </div>)}
    </div>
  );
}
