import { notFound } from 'next/navigation';
import { serverDb, FeedProduct } from '@/lib/server';
import { Grid } from '@/components/ProductCard';

export const revalidate = 60;
export default async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = serverDb();
  const [c, p] = await Promise.all([db.from('campaigns').select('name,banner_url').eq('id', id).maybeSingle(), db.rpc('campaign_products', { p_campaign: id, p_limit: 120 })]);
  if (!c.data) notFound();
  const items = ((p.data as any[]) ?? []) as FeedProduct[];
  return (<>
    {c.data.banner_url && <img src={c.data.banner_url} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 16 }} />}
    <h1 style={{ marginTop: 14 }}>{c.data.name}</h1>
    {items.length ? <Grid items={items} /> : <div className="st-empty"><h2>No products in this sale yet</h2></div>}
  </>);
}
