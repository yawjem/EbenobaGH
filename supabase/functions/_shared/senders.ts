// Thin wrappers around the three delivery channels. Each returns { ok, detail } and never throws.
export type Result = { ok: boolean; detail?: string };

const safe = async (fn: () => Promise<Result>): Promise<Result> => {
  try { return await fn(); } catch (e) { return { ok: false, detail: String(e) }; }
};

// Expo push (works for the Expo push tokens the app saves in profiles.push_token)
export const sendPush = (token: string, title: string, body: string, data: Record<string, unknown> = {}) =>
  safe(async () => {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ to: token, title, body, sound: 'default', data }),
    });
    const j = await res.json().catch(() => ({}));
    const ok = res.ok && j?.data?.status === 'ok';
    return { ok, detail: ok ? undefined : JSON.stringify(j).slice(0, 300) };
  });

// SMS goes through mNotify by default (SMS_PROVIDER=mnotify) or Brevo (SMS_PROVIDER=brevo).
// Sender: SMS_SENDER_ID, exactly as approved by the provider (max 11 letters/numbers). Recipient: 233XXXXXXXXX.
const smsNumber = (to: string) => { const d = to.replace(/\D/g, ''); return d.startsWith('0') ? `233${d.slice(1)}` : d; };

// mNotify Quick SMS: POST https://api.mnotify.com/api/sms/quick?key=<API key>, JSON body { recipient: [..], sender, message, is_schedule, schedule_date }.
// Success is {"status":"success","code":"2000",...}. Anything else is returned (shortened) in `detail` so it shows up in last_error.
const sendMnotify = (to: string, message: string, sender?: string) =>
  safe(async () => {
    const key = Deno.env.get('MNOTIFY_API_KEY');
    if (!key) return { ok: false, detail: 'MNOTIFY_API_KEY not set' };
    const res = await fetch(`https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ recipient: [smsNumber(to)], sender: sender || Deno.env.get('SMS_SENDER_ID') || 'EBENOBA', message, is_schedule: false, schedule_date: '' }),
      signal: AbortSignal.timeout(20000),
    });
    const j = await res.json().catch(() => ({}));
    const ok = res.ok && (j?.status === 'success' || String(j?.code) === '2000');
    return { ok, detail: ok ? undefined : `${res.status} ${JSON.stringify(j)}`.slice(0, 300) };
  });

// Brevo transactional SMS: POST https://api.brevo.com/v3/transactionalSMS/send (same BREVO_API_KEY as email). Success is HTTP 201 with {messageId}.
const sendBrevoSms = (to: string, message: string, sender?: string) =>
  safe(async () => {
    const key = Deno.env.get('BREVO_API_KEY');
    if (!key) return { ok: false, detail: 'BREVO_API_KEY not set' };
    const res = await fetch('https://api.brevo.com/v3/transactionalSMS/send', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: sender || Deno.env.get('SMS_SENDER_ID') || 'EbenobaGH', recipient: smsNumber(to), content: message, type: 'transactional' }),
    });
    const j = await res.json().catch(() => ({}));
    const ok = res.ok && !!j?.messageId;
    return { ok, detail: ok ? undefined : JSON.stringify(j).slice(0, 300) };
  });

// `sender` overrides SMS_SENDER_ID for one message (login codes use the OTP-approved sender, see SMS_OTP_SENDER_ID).
export const sendSms = (to: string, message: string, sender?: string) =>
  (Deno.env.get('SMS_PROVIDER') ?? 'mnotify').toLowerCase() === 'brevo' ? sendBrevoSms(to, message, sender) : sendMnotify(to, message, sender);

// Accepts "Ebenoba GH <orders@example.com>" or just "orders@example.com"
export const parseSender = (raw: string | undefined) => {
  const s = (raw ?? '').trim();
  const m = s.match(/^(.*?)\s*<([^<>]+)>$/);
  return m ? { name: m[1].replace(/^"|"$/g, '').trim() || 'Ebenoba GH', email: m[2].trim() } : { name: 'Ebenoba GH', email: s };
};

// Brevo transactional email: POST https://api.brevo.com/v3/smtp/email, header api-key.
// EMAIL_FROM must be a sender you verified in Brevo (Senders, Domains & Dedicated IPs).
export const sendEmail = (to: string, subject: string, html: string) =>
  safe(async () => {
    const key = Deno.env.get('BREVO_API_KEY');
    if (!key) return { ok: false, detail: 'BREVO_API_KEY not set' };
    const sender = parseSender(Deno.env.get('EMAIL_FROM'));
    if (!sender.email) return { ok: false, detail: 'EMAIL_FROM not set' };
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject, htmlContent: html }),
    });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok, detail: res.ok ? undefined : JSON.stringify(j).slice(0, 300) };
  });
