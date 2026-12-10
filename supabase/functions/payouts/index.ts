// POST /functions/v1/payouts   (deployed WITH JWT verification)
//   { action: 'banks' }                      any signed-in seller -> { banks: [{ name, code }] } for the "Payout details" screen
//   { action: 'send', payout_id }            admin only: approve a payout and send it with Paystack Transfers
//
// Safety: only an admin can send; the payout is claimed in one database step so two clicks can never send twice;
// the destination is the snapshot taken when the payout was created; the amount comes from the database, never the caller.
// If Paystack does not answer clearly, the payout stays "processing" and is NOT retried automatically (check the Paystack dashboard).
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, userFromRequest } from '../_shared/supabase.ts';
import { toPesewas } from '../_shared/paystack.ts';
import { friendlyFailure, recipientBody, recipientKey } from '../_shared/payouts.ts';

const PS = 'https://api.paystack.co';
let bankCache: { at: number; banks: { name: string; code: string }[] } | null = null;

async function paystack(path: string, secret: string, body?: unknown) {
  const r = await fetch(PS + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j?.status !== false, status: r.status, data: j?.data, message: j?.message as string | undefined };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const user = await userFromRequest(req);
  if (!user) return json({ error: 'Please sign in.' }, 401);
  const secret = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
  const body = await req.json().catch(() => null);
  const admin = adminClient();

  // ---------- bank list for the seller form ----------
  if (body?.action === 'banks') {
    if (bankCache && Date.now() - bankCache.at < 6 * 3600_000) return json({ banks: bankCache.banks });
    const r = await paystack('/bank?currency=GHS&type=ghipss&perPage=100', secret);
    if (!r.ok || !Array.isArray(r.data)) return json({ error: 'Could not load the list of banks. Please try again.', banks: [] }, 502);
    const banks = r.data.filter((b: any) => b?.name && b?.code && !b.is_deleted).map((b: any) => ({ name: String(b.name), code: String(b.code) }))
      .sort((a: any, b: any) => a.name.localeCompare(b.name));
    bankCache = { at: Date.now(), banks };
    return json({ banks });
  }

  // ---------- send a payout (admin) ----------
  if (body?.action !== 'send' || typeof body?.payout_id !== 'string') return json({ error: 'Unknown request.' }, 400);
  const { data: me } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (me?.role !== 'admin') return json({ error: 'Admins only.' }, 403);
  if (!secret) return json({ error: 'PAYSTACK_SECRET_KEY is not set.', code: 'not_configured' }, 503);

  const { data: p, error: claimErr } = await admin.rpc('claim_payout', { p_id: body.payout_id, p_admin: user.id });
  if (claimErr) { console.error('claim_payout', claimErr); return json({ error: 'Could not start this payout.' }, 500); }
  if (!p?.id) return json({ error: 'This payout is already being sent, or is finished.', code: 'not_claimable' }, 409);

  const fail = async (why: string, status = 200) => {
    await admin.rpc('_finish_payout', { p_id: p.id, p_ok: false, p_reason: why, p_reference: null });
    return json({ ok: false, error: why }, status);
  };

  const rb = recipientBody(p.destination);
  if (!rb) return fail('The seller\'s payout details are incomplete or invalid. Ask them to check "Payout details".');

  // recipient: created once per destination, then reused
  const { data: det } = await admin.from('shop_payout_details').select('paystack_recipient_code,recipient_key').eq('shop_id', p.shop_id).maybeSingle();
  const key = recipientKey(rb as any);
  let recipient: string | undefined = det?.recipient_key === key ? det?.paystack_recipient_code : undefined;
  if (!recipient) {
    let r;
    try { r = await paystack('/transferrecipient', secret, rb); } catch { return fail('Paystack did not answer. Try again in a moment.'); }
    if (!r.ok || !r.data?.recipient_code) return fail(friendlyFailure(r.message));
    recipient = r.data.recipient_code as string;
    await admin.from('shop_payout_details').update({ paystack_recipient_code: recipient, recipient_key: key }).eq('shop_id', p.shop_id);
  }

  let t;
  try {
    t = await paystack('/transfer', secret, {
      source: 'balance', amount: toPesewas(Number(p.amount)), recipient, currency: 'GHS',
      reason: 'Ebenoba GH payout', reference: p.transfer_ref,
    });
  } catch {
    // We do not know whether Paystack received it. Leave it "processing" so nobody sends it twice by accident.
    await admin.from('payouts').update({ failure_reason: 'No answer from Paystack. Check your Paystack dashboard before trying again.' }).eq('id', p.id);
    return json({ ok: false, unknown: true, error: 'No answer from Paystack. Check the Paystack dashboard (Transfers) before trying again.' }, 202);
  }
  if (!t.ok && t.status >= 500) {
    await admin.from('payouts').update({ failure_reason: 'Paystack had a problem. Check your Paystack dashboard before trying again.' }).eq('id', p.id);
    return json({ ok: false, unknown: true, error: 'Paystack had a problem. Check the Paystack dashboard (Transfers) before trying again.' }, 202);
  }
  if (!t.ok) return fail(friendlyFailure(t.message));

  const st = String(t.data?.status ?? '');
  await admin.from('payouts').update({ transfer_code: t.data?.transfer_code ?? null }).eq('id', p.id);
  if (st === 'success') { await admin.rpc('_finish_payout', { p_id: p.id, p_ok: true, p_reason: null, p_reference: p.transfer_ref }); return json({ ok: true, status: 'paid' }); }
  if (st === 'failed' || st === 'reversed') return fail(friendlyFailure(t.data?.reason ?? 'The transfer failed'));
  if (st === 'otp') return fail(friendlyFailure('otp'));
  return json({ ok: true, status: 'processing' });   // Paystack's webhook (transfer.success) finishes it
});
