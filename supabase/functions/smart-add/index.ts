// POST /functions/v1/smart-add   (signed-in shop owner; deployed WITH JWT verification)
// body: { images: [publicUrl, ...] }   1 to 5 pictures the app has just uploaded to product-media/<shopId>/...
// -> { listing, used, limit }
//
// Sends the pictures to Claude, which drafts the listing (title, description, category, specs, weight if printed).
// The seller reviews everything in the product form, and Publish stays disabled until every required field is filled.
// Secrets: ANTHROPIC_API_KEY (required). SMART_ADD_MODEL (optional, default claude-sonnet-5-5, which reads other languages well; set claude-haiku-5-5 to cut cost).
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, userFromRequest } from '../_shared/supabase.ts';
import { MAX_PHOTOS, SYSTEM_PROMPT, allowedUrl, extractJson, isEmpty, sanitize, userContent } from '../_shared/smartadd.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await userFromRequest(req);
  if (!user) return json({ error: 'Please sign in.' }, 401);

  const admin = adminClient();
  const { data: shop } = await admin.from('shops').select('id,status,is_official').eq('owner_id', user.id).limit(1).maybeSingle();
  if (!shop || shop.status !== 'active') return json({ error: 'Smart Add is for approved shops.', code: 'not_a_shop' }, 403);

  const body = await req.json().catch(() => null);
  const urls: unknown[] = Array.isArray(body?.images) ? body.images : [];
  const base = Deno.env.get('SUPABASE_URL')!;
  if (urls.length < 1 || urls.length > MAX_PHOTOS || !urls.every((u) => allowedUrl(u, base, shop.id)))
    return json({ error: `Send 1 to ${MAX_PHOTOS} pictures.`, code: 'bad_images' }, 400);

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) { console.error('ANTHROPIC_API_KEY is not set'); return json({ error: 'Smart Add is not switched on yet.', code: 'not_configured' }, 503); }

  // Limits: monthly free allowance (successful uses) and a daily cap on all attempts (cost protection)
  const [{ data: counts }, { data: settings }] = await Promise.all([
    admin.rpc('smart_add_counts', { p_shop: shop.id }),
    admin.from('platform_settings').select('key,value').in('key', ['smart_add_monthly_free', 'smart_add_daily_cap']),
  ]);
  const setting = (k: string, d: number) => { const v = Number((settings ?? []).find((s: any) => s.key === k)?.value); return Number.isFinite(v) ? v : d; };
  const limit = setting('smart_add_monthly_free', 20), cap = setting('smart_add_daily_cap', 30);
  const used = Number(counts?.month ?? 0), today = Number(counts?.day ?? 0);
  const official = shop.is_official === true;   // the official store has no limits
  if (!official && used >= limit) return json({ error: `You have used all ${limit} free Smart Adds this month. You can still add products by hand.`, code: 'limit_reached', used, limit }, 429);
  if (!official && today >= cap) return json({ error: 'Too many Smart Add attempts today. Please try again tomorrow, or add this one by hand.', code: 'daily_cap', used, limit }, 429);

  const [{ data: cats }, { data: brands }, { data: recent }] = await Promise.all([
    admin.from('categories').select('id,name,parent_id').order('name'),
    admin.from('brands').select('id,name'),
    admin.from('products').select('title,category_id').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(8),
  ]);

  const model = Deno.env.get('SMART_ADD_MODEL') ?? 'claude-sonnet-5-5';
  const record = (status: 'ok' | 'failed' | 'empty', usage?: any) =>
    admin.from('smart_add_usage').insert({ shop_id: shop.id, user_id: user.id, model, status, input_tokens: usage?.input_tokens ?? null, output_tokens: usage?.output_tokens ?? null });

  let text = '', usage: any;
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 50000);
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctl.signal,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 2000, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: userContent(urls as string[], cats ?? [], (recent ?? []) as any[]) }] }),
    });
    clearTimeout(timer);
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${JSON.stringify(j?.error ?? j).slice(0, 300)}`);
    usage = j.usage;
    text = (j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n');
  } catch (e) {
    console.error('smart-add AI call failed', String(e));
    await record('failed');
    return json({ error: 'Smart Add could not read your pictures just now. You were not charged. Please try again, or add the product by hand.', code: 'ai_failed' }, 502);
  }

  const raw = extractJson(text);
  if (!raw) { await record('failed', usage); return json({ error: 'Smart Add could not make sense of these pictures. You were not charged. Try clearer photos.', code: 'ai_failed' }, 502); }
  const listing = sanitize(raw, cats ?? [], brands ?? []);
  if (isEmpty(listing)) {
    await record('empty', usage);
    return json({ error: 'No product could be recognised in these pictures. Try clearer photos of the product and the writing on its box. This did not use up one of your free Smart Adds.', code: 'unrecognised', photo_problems: listing.photo_problems, used, limit }, 422);
  }
  await record('ok', usage);
  return json({ listing, used: official ? 0 : used + 1, limit: official ? null : limit });
});
