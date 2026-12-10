// Read-only client for server-rendered pages (home, product, search). Uses the public key, so it sees exactly what a signed-out visitor sees.
import { createClient } from '@supabase/supabase-js';
export const serverDb = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
export const FEED_COLS = 'id,title,price,display_price,image_url,in_stock,rating_avg,rating_count';
export type FeedProduct = { id: string; title: string; price: number; display_price: number; image_url: string | null; in_stock: boolean; rating_avg: number | null; rating_count: number | null };
