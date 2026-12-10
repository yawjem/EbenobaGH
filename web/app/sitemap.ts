import type { MetadataRoute } from 'next';
import { serverDb, SITE } from '@/lib/server';
export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE || 'http://localhost:3000';
  const db = serverDb();
  const [p, c] = await Promise.all([
    db.from('product_feed').select('id,created_at').order('created_at', { ascending: false }).limit(5000),
    db.from('categories').select('id').is('parent_id', null),
  ]);
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    ...((c.data ?? []) as any[]).map((x) => ({ url: `${base}/search?cat=${x.id}`, changeFrequency: 'daily' as const, priority: 0.6 })),
    ...((p.data ?? []) as any[]).map((x) => ({ url: `${base}/p/${x.id}`, lastModified: x.created_at, changeFrequency: 'weekly' as const, priority: 0.8 })),
  ];
}
