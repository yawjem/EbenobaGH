// Pure helpers for seller payouts (no Deno globals, so they can be tested anywhere).

// Paystack's codes for Ghana mobile money. Our seller form uses the names people know.
const MOMO_CODE: Record<string, string> = { MTN: 'MTN', Telecel: 'VOD', Vodafone: 'VOD', AT: 'ATL', AirtelTigo: 'ATL' };

export type Destination = { method: 'momo' | 'bank'; network?: string; number: string; name: string; bank?: string; bank_code?: string };

export const momoCode = (network?: string | null) => MOMO_CODE[String(network ?? '')] ?? null;

// The body Paystack's "create transfer recipient" call needs; null when the details cannot work.
export function recipientBody(d: Destination | null | undefined) {
  if (!d || !d.number || !d.name) return null;
  const number = String(d.number).replace(/\s/g, '');
  if (d.method === 'momo') {
    const code = momoCode(d.network);
    if (!code || !/^0\d{9}$/.test(number)) return null;
    return { type: 'mobile_money', name: d.name.trim(), account_number: number, bank_code: code, currency: 'GHS' };
  }
  if (d.method === 'bank') {
    if (!d.bank_code || !/^\d{6,20}$/.test(number)) return null;
    return { type: 'ghipss', name: d.name.trim(), account_number: number, bank_code: d.bank_code, currency: 'GHS' };
  }
  return null;
}

// Same destination => same key, so the Paystack recipient is created once and reused.
export const recipientKey = (b: { type: string; account_number: string; bank_code: string; name: string }) =>
  `${b.type}|${b.bank_code}|${b.account_number}|${b.name.toLowerCase()}`;

// Words a seller or admin can understand, instead of Paystack's raw message.
export function friendlyFailure(msg: string | undefined | null): string {
  const m = String(msg ?? '');
  if (/insufficient|balance/i.test(m)) return 'Your Paystack balance is too low to send this. Top it up and try again.';
  if (/otp/i.test(m)) return 'Paystack is asking for an OTP. Switch off "Confirm transfers before sending" in your Paystack dashboard, then retry.';
  if (/not (been )?(enabled|activated)|third.?party|business.*(verify|activate)|not allowed|permission/i.test(m)) return 'Transfers are not switched on for this Paystack account yet.';
  if (/recipient|account|invalid|resolve|name/i.test(m)) return 'Paystack could not use these account details. Ask the seller to check "How we pay you".';
  return m ? `Paystack said: ${m}`.slice(0, 280) : 'The transfer failed.';
}

const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
