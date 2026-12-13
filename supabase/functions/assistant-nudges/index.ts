// Cron (every few hours, e.g. 10:00, 14:00, 18:00 Accra time): the assistant opens a conversation with a shopper,
// either about a discounted product they looked at, or with a question about a category they browse.
// Shoppers can pause ("snooze") or switch this off in Account. All eligibility rules live in the database (assistant_nudge_targets).
// Deployed with --no-verify-jwt; protected by the x-cron-secret header (CRON_SECRET), like promo-notifier. No AI call is made here, so it costs nothing.
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, isCron } from '../_shared/supabase.ts';
import { sendPush } from '../_shared/senders.ts';
import { nudgeMessage } from '../_shared/assistant.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!isCron(req)) return json({ error: 'forbidden' }, 403);
  const admin = adminClient();
  const { data: targets, error } = await admin.rpc('assistant_nudge_targets');
  if (error) { console.error(error); return json({ error: 'targets failed' }, 500); }

  let sent = 0, skipped = 0;
  for (const t of (targets ?? []).slice(0, 100)) {
    const { data: prof } = await admin.from('profiles').select('push_token').eq('id', t.user_id).maybeSingle();
    if (!prof?.push_token) { skipped++; continue; }
    const m = nudgeMessage({ kind: t.kind, first_name: t.first_name, title: t.title, price: t.price, was_price: t.was_price, discount_pct: t.discount_pct, category_name: t.category_name });
    const r = await sendPush(prof.push_token, m.title, m.body, { kind: 'assistant', product_id: t.product_id ?? undefined });
    if (!r.ok) { console.error('assistant push failed', r.detail); skipped++; continue; }
    await Promise.all([
      admin.from('assistant_nudges').insert({ user_id: t.user_id, kind: t.kind, product_id: t.product_id, category_id: t.category_id }),
      admin.from('assistant_messages').insert({ user_id: t.user_id, role: 'assistant', content: m.chat, kind: t.kind }),
    ]);
    sent++;
  }
  return json({ candidates: targets?.length ?? 0, sent, skipped });
});
