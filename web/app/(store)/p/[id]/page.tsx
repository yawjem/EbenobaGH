import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverDb, SITE, FeedProduct } from '@/lib/server';
import { Grid } from '@/components/ProductCard';
import { ProductView } from '@/components/ProductView';
import { Reviews } from '@/components/Reviews';
import { ghs } from '@/lib/format';

export const revalidate = 60;
const UUID = /^[0-9a-f-]{36}$/i;

async function load(id: string) {
  if (!UUID.test(id)) return null;
  const db = serverDb();
  const [f, m, v, r] = await Promise.all([
    db.from('product_feed').select('*').eq('id', id).maybeSingle(),
    db.from('product_media').select('id,url,slot,kind,position').eq('product_id', id).order('position'),
    db.from('product_variants').select('id,label,stock_qty,price_override').eq('product_id', id).eq('is_active', true),
    db.rpc('related_products', { p_product: id, p_limit: 10 }),
  ]);
  if (!f.data) return null;
  return { p: f.data as any, media: (m.data ?? []) as any[], variants: (v.data ?? []) as any[], related: ((r.data as any[]) ?? []) as FeedProduct[] };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: 'Product not found' };
  const desc = (d.p.description || `${d.p.title} on Ebenoba GH`).slice(0, 160);
  return { title: d.p.title, description: desc, alternates: SITE ? { canonical: `${SITE}/p/${d.p.id}` } : undefined,
    openGraph: { title: d.p.title, description: desc, images: d.p.image_url ? [d.p.image_url] : undefined, type: 'website' } };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id);
  if (!d) notFound();
  const { p, media, variants, related } = d;
  const ld = {
    '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.description ?? undefined, image: media.map((x) => x.url).filter(Boolean),
    ...(p.rating_count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(p.rating_avg).toFixed(1), reviewCount: p.rating_count } } : {}),
    offers: { '@type': 'Offer', priceCurrency: 'GHS', price: Number(p.display_price).toFixed(2), availability: variants.some((v) => v.stock_qty > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <ProductView p={p} media={media} variants={variants} />
      <Reviews productId={p.id} />
      {related.length > 0 && (<><h2 className="st-h2">You may also like</h2><Grid items={related} /></>)}
    </>
  );
}
