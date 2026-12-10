'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMyShop } from '@/lib/seller';
import { ghs } from '@/lib/format';

const RANGES = [7, 30, 90];
const short = (d: string) => new Date(d).toLocaleDateString('en-GH', { day: 'numeric', month: 'short' });

export default function Overview() {
  const { shop } = useMyShop();
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<any>(null); const [month, setMonth] = useState<any>(null);
  useEffect(() => {
    if (!shop) return;
    const dom = new Date().getUTCDate(); // Accra is UTC+0 all year
    Promise.all([supabase.rpc('seller_stats', { p_shop: shop.id, p_days: days }), supabase.rpc('seller_stats', { p_shop: shop.id, p_days: dom })])
      .then(([a, b]) => { setStats(a.data); setMonth(b.data); });
  }, [shop?.id, days]);
  if (!shop) return null;
  const todo = stats?.to_do ?? {}; const bal = stats?.balance ?? {};
  const series: any[] = stats?.series ?? []; const max = Math.max(1, ...series.map((d) => Number(d.sales)));
  const goal = Number(shop.monthly_goal) || 0; const pct = goal ? Math.min(100, Math.round((Number(month?.sales ?? 0) / goal) * 100)) : 0;
  const prev = Number(stats?.prev_sales ?? 0), now = Number(stats?.sales ?? 0);
  return (
    <div>
      <h1>Overview</h1>
      <h2 className="sc-h">Needs attention</h2>
      <div className="sc-tiles">
        <Link href="/seller/orders" className="sc-tile"><b>{todo.to_pack ?? 0}</b>To pack</Link>
        <Link href="/seller/orders" className="sc-tile"><b>{todo.ready ?? 0}</b>Ready for pickup</Link>
        <Link href="/seller/orders?tab=returns" className="sc-tile"><b>{todo.open_returns ?? 0}</b>Open returns</Link>
        <Link href="/seller/products" className="sc-tile"><b>{todo.low_stock ?? 0}</b>Low stock</Link>
      </div>
      <h2 className="sc-h">This month</h2>
      <div className="st-box">
        <div className="muted">Sales so far</div><div className="sc-big">{ghs(month?.sales)}</div>
        {goal > 0 ? <><div className="sc-bar"><i style={{ width: pct + '%' }} /></div><div className="muted">Goal {ghs(goal)} · {pct}%</div></> : <Link href="/seller/profile">Set a monthly sales goal →</Link>}
      </div>
      <h2 className="sc-h">Your money</h2>
      <div className="sc-tiles">
        <div className="sc-tile gold"><b>{ghs(bal.pending)}</b>On hold</div>
        <div className="sc-tile green"><b>{ghs(bal.available)}</b>Ready to pay out</div>
        <div className="sc-tile navy"><b>{ghs(bal.paid_out)}</b>Paid out</div>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>Earnings are held for a few days after delivery in case of returns, then paid to the mobile money or bank account. <Link href="/seller/earnings">Earnings and payouts →</Link></p>
      <h2 className="sc-h">Sales</h2>
      <div className="st-filters">{RANGES.map((r) => <button key={r} className={`st-chip ${days === r ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setDays(r)}>{r} days</button>)}</div>
      <div className="st-box">
        {!stats ? <div className="st-skel" style={{ height: 160 }} /> : <>
          <div className="sc-split">
            <div><div className="muted">Sales</div><div className="sc-big">{ghs(stats.sales)}</div>
              {prev > 0 && <div className="muted">{now >= prev ? '▲' : '▼'} {Math.abs(Math.round(((now - prev) / prev) * 100))}% vs the previous {days} days</div>}</div>
            <div style={{ textAlign: 'right' }}><div className="muted">Earned (after commission)</div><div className="sc-big" style={{ color: '#17714A' }}>{ghs(stats.earnings)}</div><div className="muted">{stats.orders} orders · {stats.units} items</div></div>
          </div>
          <div className="sc-chart" role="img" aria-label="Sales per day">
            {series.map((d) => <div key={d.day} title={`${short(d.day)}: ${ghs(d.sales)} (${d.orders} orders)`} style={{ height: Math.max(2, (Number(d.sales) / max) * 100) + '%' }} />)}
          </div>
          <div className="sc-split muted" style={{ fontSize: 12 }}><span>{series[0] ? short(series[0].day) : ''}</span><span>{series.length ? short(series[series.length - 1].day) : ''}</span></div>
        </>}
      </div>
      <h2 className="sc-h">Best sellers ({days} days)</h2>
      <div className="st-box">
        {(stats?.top_products ?? []).length === 0 ? <span className="muted">Best sellers show here after the first sales.</span> :
          (stats.top_products as any[]).map((p, i) => <div key={p.title} className="sc-rowline"><span><b>{i + 1}.</b> {p.title}</span><span><b>{ghs(p.revenue)}</b> <span className="muted">{p.units} sold</span></span></div>)}
      </div>
    </div>
  );
}
