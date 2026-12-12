// Read-only client for server-rendered pages (home, product, search). Uses the public key, so it sees exactly what a signed-out visitor sees.
import { createClient } from '@supabase/supabase-js';
export const serverDb = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
export const FEED_COLS = 'id,title,price,display_price,image_url,in_stock,rating_avg,rating_count';
export type FeedProduct = { id: string; title: string; price: number; display_price: number; image_url: string | null; in_stock: boolean; rating_avg: number | null; rating_count: number | null };

// One call for any product list. Cheap at any catalogue size (see migration 020).
export async function catalog(args: { q?: string | null; categories?: string[] | null; inStock?: boolean; featured?: boolean; sort?: string; limit?: number; offset?: number; count?: boolean }) {
  const { data } = await serverDb().rpc('catalog_page', { p_q: args.q ?? null, p_categories: args.categories ?? null, p_in_stock: !!args.inStock, p_featured: !!args.featured, p_sort: args.sort ?? 'new', p_limit: args.limit ?? 30, p_offset: args.offset ?? 0, p_count: !!args.count });
  return { items: ((data as any)?.items ?? []) as FeedProduct[], total: Number((data as any)?.total ?? 0) };
}
