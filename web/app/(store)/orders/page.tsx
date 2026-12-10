'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRequireSignIn } from '@/lib/guard';
import { dateTime, ghs, STATUS_LABEL } from '@/lib/format';

export default function Orders() {
  const { session, loading } = useRequireSignIn();
  const [orders, setOrders] = useState<any[] | null>(null);
  useEffect(() => {
    if (!session) return;
    supabase.from('orders').select('id,order_number,total,status,created_at,packages(id,status)').order('created_at', { ascending: false }).then(({ data }) => setOrders(data ?? []));
  }, [session?.user.id]);
  if (loading || !session || orders === null) return <div className="st-skel" style={{ height: 200 }} />;
  if (!orders.length) return <div className="st-empty"><h2>No orders yet</h2><p>When you place an order, it appears here.</p><Link className="btn" href="/">Start shopping</Link></div>;
  return (
    <>
      <h1>My orders</h1>
      <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
        {orders.map((o) => {
          const st = o.status === 'paid' && o.packages?.length ? o.packages[0].status : o.status;
          return (
            <Link key={o.id} href={`/orders/${o.id}`} className="st-box" style={{ color: 'var(--text)', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <div><b>{o.order_number}</b><div className="muted small">{dateTime(o.created_at)} · {o.packages?.length ?? 0} package{o.packages?.length === 1 ? '' : 's'}</div></div>
              <div style={{ textAlign: 'right' }}><b>{ghs(o.total)}</b><div><span className="badge brand">{STATUS_LABEL[st] ?? st}</span></div></div>
            </Link>);
        })}
      </div>
    </>
  );
}
