// Seller money screens: balances, "how we pay you", and the statement export.
import { supabase } from './supabase';

export type PayoutSummary = { shop_id: string; held: number; ready: number; in_transit: number; paid: number; weekday: number; minimum: number; hold_days: number; details_ok: boolean };

export async function payoutSummary(): Promise<PayoutSummary | null> {
  const { data } = await supabase.rpc('my_payout_summary');
  return data ?? null;
}

// Banks come from Paystack (through our Edge Function), so the codes are always the right ones.
export async function loadBanks(): Promise<{ name: string; code: string }[]> {
  const { data, error } = await supabase.functions.invoke('payouts', { body: { action: 'banks' } });
  if (error || !Array.isArray(data?.banks)) return [];
  return data.banks;
}

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekdayName = (n: number) => DAYS[n] ?? 'Wednesday';

// The next payout day, today included (the batch is prepared in the morning).
export function nextPayoutDate(weekday: number, from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const today = d.getDay() === 0 ? 7 : d.getDay();     // 1 = Monday ... 7 = Sunday
  d.setDate(d.getDate() + ((weekday - today + 7) % 7));
  return d;
}

const cell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n');

export const payoutStatusText: Record<string, { text: string; tone: 'ok' | 'wait' | 'bad' }> = {
  pending_approval: { text: 'Being checked', tone: 'wait' },
  processing: { text: 'On its way', tone: 'wait' },
  paid: { text: 'Paid', tone: 'ok' },
  failed: { text: 'Problem. We are sorting it out', tone: 'bad' },
  cancelled: { text: 'Cancelled', tone: 'bad' },
  pending: { text: 'Being checked', tone: 'wait' },
};
