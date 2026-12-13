// POST /functions/v1/refunds   (deployed WITH JWT verification; admins only)
//   { action: 'send', return_id, amount, bearer: 'platform' | 'seller', note? }   send the customer's refund through Paystack
//   { action: 'sync', refund_id }                                                  ask Paystack where a refund stands
//
// Safety: only an admin can send; the refund is claimed in one database step (one live refund per return, never more than the item or
// the payment); the original payment reference comes from the database, never from the caller. If Paystack does not answer clearly the
// refund stays "processing" and is NOT retried automatically: check the Paystack dashboard, then settle it on the Returns page.
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, userFromRequest } from '../_shared/supabase.ts';
import { toPesewas } from '../_shared/paystack.ts';
import { REFUND_ERRORS, friendlyRefundFailure, mapRefundStatus } from '../_shared/refunds.ts';
import { isUuid, clip } from '../_shared/assistant.ts';

const PS = 'https://api.paystack.co';
async function paystack(path: string, secret: string, body?: unknown) {
  const r = await fetch(PS + path, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j?.status !== false, status: r.status, data: j?.data, message: j?.message as string | undefined };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const user = await userFromRequest(req);
  if (!user) return json({ error: 'Please sign in.' }, 401);
  const admin = adminClient();
  const { data: me } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'Admins only.' }, 403);
  const secret = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
  if (!secret) return json({ error: 'PAYSTACK_SECRET_KEY is not set.', code: 'not_configured' }, 503);
  const body = await req.json().catch(() => null);

  // ---------- check a refund with Paystack ----------
  if (body?.action === 'sync') {
    if (!isUuid(body.refund_id)) return json({ error: 'Unknown refund.' }, 400);
    const { data: f } = await admin.from('refunds').select('id,paystack_refund_id,status,method').eq('id', body.refund_id).maybeSingle();
    if (!f || f.method !== 'paystack') return json({ error: 'Unknown refund.' }, 404);
    if (!f.paystack_refund_id) return json({ error: 'Paystack has not given this refund a number yet. Check the Paystack dashboard.', code: 'no_id' }, 409);
    const r = await paystack(`/refund/${encodeURIComponent(f.paystack_refund_id)}`, secret);
    if (!r.ok) return json({ error: friendlyRefundFailure(r.message), code: 'paystack' }, 502);
    const st = mapRefundStatus(r.data?.status);
    await admin.rpc('_finish_refund', { p_id: f.id, p_state: st, p_paystack_status: String(r.data?.status ?? ''), p_paystack_id: String(r.data?.id ?? f.paystack_refund_id), p_reason: st === 'failed' ? 'Paystack could not complete the refund. The money stays in the Paystack balance.' : null, p_expected: r.data?.expected_at ?? null });
    return json({ ok: true, status: st, paystack_status: r.data?.status ?? null });
  }

  // ---------- send a refund ----------
  if (body?.action !== 'send' || !isUuid(body?.return_id)) return json({ error: 'Unknown request.' }, 400);
  const amount = Number(body.amount);
  const note = clip(body.note, 200);
  const { data: s, error: claimErr } = await admin.rpc('_start_refund', { p_return: body.return_id, p_admin: user.id, p_amount: amount, p_bearer: body.bearer, p_note: note || null, p_manual: false });
  if (claimErr) { console.error('_start_refund', claimErr); return json({ error: 'Could not start this refund.' }, 500); }
  if (!s?.ok) return json({ ok: false, error: REFUND_ERRORS[s?.code] ?? 'This refund cannot be sent.', code: s?.code, max: s?.max }, s?.code === 'bad_amount' || s?.code === 'bad_bearer' ? 400 : 409);

  let r;
  try {
    r = await paystack('/refund', secret, {
      transaction: s.transaction, amount: toPesewas(Number(s.amount)), currency: 'GHS', reference: s.reference,
      customer_note: 'Refund for an item that broke in transport', merchant_note: note || 'Ebenoba GH return',
    });
  } catch {
    // No answer: it may or may not have been created. Leave it processing; the admin checks Paystack and settles it.
    return json({ ok: false, pending: true, refund_id: s.refund_id, error: 'Paystack did not answer. The refund is marked as processing and will not be sent again automatically. Check the Paystack dashboard, then use "Check status" or settle it on this page.' }, 202);
  }
  if (!r.ok) {
    const why = friendlyRefundFailure(r.message);
    await admin.rpc('_finish_refund', { p_id: s.refund_id, p_state: 'failed', p_paystack_status: 'failed', p_paystack_id: null, p_reason: why, p_expected: null });
    return json({ ok: false, error: why, refund_id: s.refund_id });
  }
  const st = mapRefundStatus(r.data?.status);
  await admin.rpc('_finish_refund', { p_id: s.refund_id, p_state: st, p_paystack_status: String(r.data?.status ?? 'pending'), p_paystack_id: r.data?.id != null ? String(r.data.id) : null,
    p_reason: st === 'failed' ? 'Paystack could not complete the refund.' : null, p_expected: r.data?.expected_at ?? null });
  return json({ ok: true, refund_id: s.refund_id, status: st, expected_at: r.data?.expected_at ?? null });
});
