// POST /functions/v1/assistant   (signed-in shopper; deployed WITH JWT verification)
// body: { message: string, product_id?: uuid }   -> { reply, cards, remaining }
// The shopping assistant. Ebenoba pays for each message, so there is a daily limit per shopper (setting assistant_daily_limit).
// Secrets: ANTHROPIC_API_KEY (required). ASSISTANT_MODEL (optional, default claude-sonnet-5-5 for natural conversation; set claude-haiku-5-5 to cut cost).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, userFromRequest } from '../_shared/supabase.ts';
import { HISTORY, MAX_MESSAGE, SYSTEM_PROMPT, TOOLS, addNote, clip, isUuid, num, runAgent, toModelMessages, withMemory } from '../_shared/assistant.ts';

const FEED = 'id,title,price,display_price,image_url,in_stock,rating_avg,rating_count,shop_name,category_id';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const user = await userFromRequest(req);
  if (!user) return json({ error: 'Please sign in to chat with the assistant.', code: 'sign_in' }, 401);

  const body = await req.json().catch(() => null);
  const message = clip(body?.message, MAX_MESSAGE);
  if (!message) return json({ error: 'Please type a message.', code: 'empty' }, 400);
  const contextProduct = isUuid(body?.product_id) ? body.product_id : null;

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) { console.error('ANTHROPIC_API_KEY is not set'); return json({ error: 'The assistant is not switched on yet.', code: 'not_configured' }, 503); }

  const admin = adminClient();
  const uc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization')! } }, auth: { persistSession: false, autoRefreshToken: false } });

  // Daily limit (counted when the message is accepted, so failed attempts cannot be used to run up the bill)
  const [{ data: setting }, { data: usage }] = await Promise.all([
    admin.from('platform_settings').select('value').eq('key', 'assistant_daily_limit').maybeSingle(),
    admin.from('assistant_usage').select('messages').eq('user_id', user.id).eq('day', new Date(Date.now()).toISOString().slice(0, 10)).maybeSingle(),
  ]);
  const limit = Number.isFinite(Number(setting?.value)) ? Number(setting!.value) : 30;
  const used = Number(usage?.messages ?? 0);
  if (used >= limit) return json({ error: `The daily limit of ${limit} assistant messages has been reached. It resets at midnight, and the catalogue can still be browsed as usual.`, code: 'daily_limit', remaining: 0 }, 429);

  const { data: hist } = await admin.from('assistant_messages').select('role,content,cards,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(HISTORY);
  const [{ data: mem }, { data: prof }] = await Promise.all([
    admin.from('assistant_memory').select('notes').eq('user_id', user.id).maybeSingle(),
    admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
  ]);
  let notes: string = mem?.notes ?? '';
  const system = withMemory(SYSTEM_PROMPT, { notes, firstName: (prof?.full_name ?? '').trim().split(/\s+/)[0] || null, today: new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' }) });
  const past = toModelMessages(((hist ?? []) as any[]).reverse());
  const turn = contextProduct ? `${message}\n\n[The shopper is currently viewing the product with id ${contextProduct}.]` : message;
  const messages = [...past, { role: 'user', content: turn }];
  while (messages.length > 1 && messages[0].role !== 'user') messages.shift();

  // ----- tools -----
  const cards = new Map<string, any>();
  let cats: any[] | null = null;
  const toCard = (p: any, v?: any, qty?: number) => ({ product_id: p.id, title: p.title, price: Number(v?.price_override ?? p.display_price), was: Number(p.price) > Number(p.display_price) ? Number(p.price) : null,
    image: p.image_url ?? null, in_stock: !!p.in_stock, rating: Number(p.rating_avg ?? 0), reviews: Number(p.rating_count ?? 0), shop_name: p.shop_name,
    variant_id: v?.id ?? null, variant_label: v?.label ?? null, stock: v?.stock_qty ?? null, suggested_qty: qty ?? null });
  const firstVariant = async (productId: string) => {
    const { data } = await uc.from('product_variants').select('id,label,stock_qty,price_override').eq('product_id', productId).eq('is_active', true).order('stock_qty', { ascending: false }).limit(1);
    return data?.[0];
  };

  const runTool = async (name: string, a: any): Promise<unknown> => {
    if (name === 'search_products') {
      let ids: string[] | null = null;
      const cat = clip(a.category, 60);
      if (cat) {
        cats ??= ((await admin.from('categories').select('id,name,parent_id')).data ?? []) as any[];
        const hit = cats.filter((c) => c.name.toLowerCase().includes(cat.toLowerCase()));
        ids = hit.flatMap((c) => [c.id, ...cats!.filter((k) => k.parent_id === c.id).map((k) => k.id)]);
        if (!ids.length) ids = null;
      }
      const sort = ['new', 'low', 'high'].includes(a.sort) ? a.sort : 'new';
      const { data, error } = await uc.rpc('catalog_page', { p_q: clip(a.query, 80) || null, p_categories: ids, p_in_stock: true, p_sort: sort, p_limit: 40, p_offset: 0 });
      if (error) return { error: 'Search is unavailable right now.' };
      const lo = num(a.min_price), hi = num(a.max_price);
      const items = ((data as any)?.items ?? []).filter((p: any) => (lo == null || p.display_price >= lo) && (hi == null || p.display_price <= hi)).slice(0, 8);
      return { count: items.length, products: items.map((p: any) => ({ id: p.id, title: p.title, price_ghs: p.display_price, was_ghs: p.price > p.display_price ? p.price : null, rating: p.rating_avg, reviews: p.rating_count, in_stock: p.in_stock })),
        note: items.length ? undefined : 'No matching products. Try broader words or a higher budget.' };
    }
    if (name === 'get_product') {
      if (!isUuid(a.product_id)) return { error: 'Invalid product id.' };
      const { data: p } = await uc.from('product_feed').select('*').eq('id', a.product_id).maybeSingle();
      if (!p) return { error: 'That product is not available.' };
      const [{ data: vars }, { data: addr }, { data: rev }] = await Promise.all([
        uc.from('product_variants').select('id,label,stock_qty,price_override').eq('product_id', p.id).eq('is_active', true),
        uc.from('addresses').select('region,city').eq('user_id', user.id).eq('country_code', 'GH').order('is_default', { ascending: false }).limit(1).maybeSingle(),
        uc.rpc('product_review_summary', { p_product: p.id }),
      ]);
      const est = addr?.region ? (await uc.rpc('product_delivery_estimate', { p_product: p.id, p_region: addr.region, p_city: addr.city ?? null })).data : null;
      return { id: p.id, title: p.title, price_ghs: p.display_price, was_ghs: p.price > p.display_price ? p.price : null, seller: p.shop_name, seller_rating: p.shop_rating,
        rating: p.rating_avg, reviews: p.rating_count, review_breakdown: rev ?? null, returnable: p.is_returnable, description: clip(p.description, 700), specs: p.specs ?? {},
        options: (vars ?? []).map((v: any) => ({ variant_id: v.id, label: v.label, price_ghs: v.price_override ?? p.display_price, in_stock: v.stock_qty > 0, left: v.stock_qty <= 5 ? v.stock_qty : undefined })),
        delivery_to_default_address: est ?? 'The shopper has no saved Ghana address, so no estimate is available. They can choose a location on the product page.' };
    }
    if (name === 'show_products') {
      const ids = (Array.isArray(a.product_ids) ? a.product_ids : []).filter(isUuid).slice(0, 4);
      if (!ids.length) return { error: 'No valid product ids.' };
      const { data } = await uc.from('product_feed').select(FEED).in('id', ids);
      for (const p of data ?? []) { if (!cards.has(p.id)) cards.set(p.id, toCard(p, await firstVariant(p.id))); }   // never replace a card that already carries an add-to-cart offer
      return { shown: (data ?? []).length };
    }
    if (name === 'propose_add_to_cart') {
      if (!isUuid(a.variant_id)) return { error: 'Invalid option id.' };
      const qty = Math.min(10, Math.max(1, Math.floor(Number(a.quantity) || 1)));
      const { data: vv } = await uc.from('product_variants').select('id,label,stock_qty,price_override,product_id,is_active').eq('id', a.variant_id).limit(1);
      const v = vv?.[0];
      if (!v || !v.is_active) return { error: 'That option is not available.' };
      if (v.stock_qty < qty) return { error: `Only ${v.stock_qty} left in stock.` };
      const { data: pp } = await uc.from('product_feed').select(FEED).in('id', [v.product_id]);
      const p = pp?.[0];
      if (!p) return { error: 'That product is not available.' };
      cards.set(p.id, toCard(p, v, qty));
      return { ok: true, note: 'An "Add to cart" button is now shown to the shopper. Ask them to tap it when ready.' };
    }
    if (name === 'remember') {
      const note = clip(a.note, 200);
      if (!note) return { error: 'Nothing to save.' };
      notes = addNote(notes, note);
      await admin.from('assistant_memory').upsert({ user_id: user.id, notes, updated_at: new Date().toISOString() });
      return { ok: true };
    }
    if (name === 'my_orders') {
      const lim = Math.min(10, Math.max(1, Math.floor(Number(a.limit) || 5)));
      const { data } = await uc.from('orders').select('id,order_number,status,total,created_at,packages(status,eta_from,eta_to)').eq('buyer_id', user.id).order('created_at', { ascending: false }).limit(lim);
      return { orders: (data ?? []).map((o: any) => ({ order_id: o.id, number: o.order_number, status: o.status, total_ghs: o.total, placed: o.created_at,
        packages: (o.packages ?? []).map((k: any) => ({ status: k.status, arrives_from: k.eta_from, arrives_to: k.eta_to })) })) };
    }
    if (name === 'order_details') {
      if (!isUuid(a.order_id)) return { error: 'Invalid order id.' };
      const { data: o } = await uc.from('orders').select('id,order_number,status,total,delivery_total,created_at,packages(order_number,status,eta_from,eta_to,delivered_at,delivery_method,courier_name,tracking_number,shops(name),order_items(title,quantity,line_total),package_status_history(status,created_at))').eq('id', a.order_id).eq('buyer_id', user.id).maybeSingle();
      return o ?? { error: 'Order not found for this account.' };
    }
    return { error: 'Unknown tool.' };
  };

  const model = Deno.env.get('ASSISTANT_MODEL') ?? 'claude-sonnet-5-5';
  const callModel = async (msgs: any[]) => {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45000);
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctl.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 1200, system, tools: TOOLS, messages: msgs }),
      });
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Anthropic ${res.status}: ${JSON.stringify(j?.error ?? j).slice(0, 300)}`);
      return j;
    } finally { clearTimeout(timer); }
  };

  // Count the message first (a failed AI call still counts only once per request, which is cheap and keeps the cap honest).
  await admin.rpc('assistant_count', { p_user: user.id });

  let result;
  try { result = await runAgent({ callModel, runTool, messages }); }
  catch (e) {
    console.error('assistant failed', String(e));
    return json({ error: 'The assistant could not answer just now. Please try again in a moment.', code: 'ai_failed', remaining: Math.max(0, limit - used - 1) }, 502);
  }
  const reply = result.text || 'I was not able to put an answer together. Could you rephrase the question?';
  const cardList = [...cards.values()];
  await Promise.all([
    admin.from('assistant_messages').insert([{ user_id: user.id, role: 'user', content: message }, { user_id: user.id, role: 'assistant', content: reply.slice(0, 4000), cards: cardList.length ? cardList : null }]),
    admin.rpc('assistant_count', { p_user: user.id, p_in: result.input, p_out: result.output, p_msg: 0 }),
  ]);
  return json({ reply, cards: cardList, remaining: Math.max(0, limit - used - 1) });
});
