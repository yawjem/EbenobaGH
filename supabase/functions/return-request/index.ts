// POST /functions/v1/return-request   (signed-in shopper; deployed WITH JWT verification)
// body: { package_id, order_item_id?, details?, photos: [base64 JPEG/PNG, ...] (1 to 3, the first = rider holding the broken item), submit_for_review?: boolean }
// Accepts a return ONLY for an item that broke in transport, shown by a live photo of the rider holding it with the rider's face visible.
// The photo is checked automatically (advisory AI vision). Clear failures ask for a retake; after 2 failed checks, or when the check is unavailable,
// the request goes to a person at Ebenoba GH (manual_review) instead of being refused.
// Secrets: ANTHROPIC_API_KEY (optional here: without it every request goes to manual review). RETURN_CHECK_MODEL (default claude-haiku-5-5).
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, userFromRequest } from '../_shared/supabase.ts';
import { CHECK_PROMPT, FREE_ATTEMPTS, MAX_ATTEMPTS, MAX_PHOTOS, MAX_PHOTO_BYTES, PROBLEM_TEXT, b64Bytes, imageType, parseCheck, problems } from '../_shared/returnPhoto.ts';
import { isUuid, clip } from '../_shared/assistant.ts';

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const user = await userFromRequest(req);
  if (!user) return json({ error: 'Please sign in first.', code: 'sign_in' }, 401);

  const body = await req.json().catch(() => null);
  if (!isUuid(body?.package_id)) return json({ error: 'Package missing.', code: 'bad_request' }, 400);
  const item = body?.order_item_id == null ? null : isUuid(body.order_item_id) ? body.order_item_id : undefined;
  if (item === undefined) return json({ error: 'Item not valid.', code: 'bad_request' }, 400);
  const photos: string[] = Array.isArray(body?.photos) ? body.photos.filter((p: unknown) => typeof p === 'string') : [];
  if (photos.length < 1 || photos.length > MAX_PHOTOS) return json({ error: `Send 1 to ${MAX_PHOTOS} photos. The first must show the rider holding the broken item.`, code: 'no_photo' }, 400);
  for (const p of photos) {
    if (!imageType(p)) return json({ error: 'Only photos taken with the camera can be used.', code: 'bad_image' }, 400);
    if (b64Bytes(p) > MAX_PHOTO_BYTES) return json({ error: 'A photo is too large. Please retake it.', code: 'too_large' }, 413);
  }
  const details = clip(body?.details, 1000);
  const wantsReview = body?.submit_for_review === true;
  const admin = adminClient();

  // 1) Eligibility first, so nothing is spent on a photo check that cannot lead anywhere.
  const { data: prob } = await admin.rpc('_return_problem', { p_user: user.id, p_package: body.package_id, p_item: item });
  if (prob) return json({ error: PROBLEM_TEXT[prob as string] ?? 'This return cannot be requested.', code: prob }, 409);

  // 2) Attempt counter.
  const { data: attempts } = await admin.rpc('return_attempt', { p_user: user.id, p_package: body.package_id });
  const tries = Number(attempts ?? 1);
  if (tries > MAX_ATTEMPTS) return json({ error: 'Too many attempts for this delivery. Please contact Ebenoba GH support.', code: 'too_many' }, 429);

  // 3) Photo check (advisory). Unavailable or unreadable -> manual review, never a refusal.
  let check: any = null; let manual = false;
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (key) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctl.signal,
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: Deno.env.get('RETURN_CHECK_MODEL') ?? 'claude-haiku-5-5', max_tokens: 300,
          messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: imageType(photos[0]), data: photos[0] } }, { type: 'text', text: CHECK_PROMPT }] }] }),
      });
      clearTimeout(t);
      const j: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Anthropic ${res.status}`);
      check = parseCheck((j.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n'));
    } catch (e) { console.error('return photo check failed', String(e)); }
  }
  if (!check) { manual = true; check = { unavailable: true }; }
  else {
    const bad = problems(check);
    if (bad.length) {
      if (!(wantsReview && tries > FREE_ATTEMPTS)) {
        return json({ error: 'The photo does not yet show what is needed.', code: 'photo_rejected', problems: bad, can_submit_for_review: tries >= FREE_ATTEMPTS, attempts: tries }, 422);
      }
      manual = true;   // the customer insisted after repeated tries: a person decides
    }
  }

  // 4) Keep the photos (private bucket, server clock), then create the request.
  const stamp = Date.now(); const paths: string[] = [];
  for (let i = 0; i < photos.length; i++) {
    const type = imageType(photos[i])!; const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${user.id}/${body.package_id}/${stamp}-${i}.${ext}`;
    const { error } = await admin.storage.from('return-evidence').upload(path, b64ToBytes(photos[i]), { contentType: type, upsert: false });
    if (error) { console.error('evidence upload failed', error.message); if (paths.length) await admin.storage.from('return-evidence').remove(paths); return json({ error: 'The photo could not be saved. Please try again.', code: 'upload_failed' }, 502); }
    paths.push(path);
  }
  const { data: id, error } = await admin.rpc('create_return', { p_user: user.id, p_package: body.package_id, p_item: item, p_details: details || null, p_photos: paths, p_check: check, p_manual: manual });
  if (error) {
    await admin.storage.from('return-evidence').remove(paths);
    const m = String(error.message ?? '').match(/(not_your_package|not_eligible_yet|window_closed|bad_item|already_requested|no_photo)/);
    const code = m ? m[1] : 'failed';
    return json({ error: PROBLEM_TEXT[code] ?? 'The return could not be created. Please try again.', code }, m ? 409 : 500);
  }
  return json({ ok: true, return_id: id, manual_review: manual });
});
