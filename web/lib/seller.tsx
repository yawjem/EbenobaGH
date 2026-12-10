'use client';
// Seller centre on the web: the shop of the signed-in user, picture upload and small helpers.
// Same tables, rules and functions as the phone app, so both always show the same data.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useSession } from './session';

type Ctx = { shop: any | null; loading: boolean; reload: () => Promise<void> };
const C = createContext<Ctx>({ shop: null, loading: true, reload: async () => {} });
export const useMyShop = () => useContext(C);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const [shop, setShop] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const uid = session?.user.id;
  const reload = useCallback(async () => {
    if (!uid) { setShop(null); setLoading(false); return; }
    const { data } = await supabase.from('shops').select('*').eq('owner_id', uid).limit(1).maybeSingle();
    setShop(data); setLoading(false);
  }, [uid]);
  useEffect(() => { reload(); }, [reload]);
  return <C.Provider value={{ shop, loading, reload }}>{children}</C.Provider>;
}

// Shrinks a picture before upload (long side 1600px, JPEG). Phone photos are often 5 to 10 MB.
export async function prepareImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error('Please choose a picture (JPG or PNG).');
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); if (!g) return file;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return blob && blob.size > 0 ? blob : file;
  } catch {
    if (file.size > 8 * 1024 * 1024) throw new Error('That picture is too large. Please choose one under 8 MB.');
    return file;
  }
}

// Uploads to Storage and returns the public link. The first folder MUST be the shop id (the storage policy checks it).
export async function uploadImage(bucket: 'shop-assets' | 'product-media', folder: string, blob: Blob): Promise<string> {
  const ext = blob.type === 'image/png' ? 'png' : 'jpg';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  if (!blob.size) throw new Error('The picture could not be read. Please pick it again.');
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
  if (error) throw new Error(error.message);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export const friendlyError = (m: string) =>
  m.includes('application_pending') ? 'An application is already waiting for review.'
  : m.includes('already_has_shop') ? 'A shop already exists for this account.'
  : m.includes('missing_details') ? 'Please fill in the shop name, phone, region and city.'
  : m.includes('not_authenticated') ? 'Please sign in first.'
  : m;

// ---- Smart Add ----
export type SmartListing = {
  title: string | null; description: string | null; category_id: string | null; brand_name: string | null; brand_id: string | null;
  specs: { name: string; value: string }[]; variants: string[]; weight_kg: number | null; weight_evidence: string | null;
  photo_problems: string[]; confidence: 'high' | 'medium' | 'low'; missing: string[];
};
export type SmartDraft = { listing: SmartListing; photos: string[] };
const DRAFT_KEY = 'eb_smart_draft';
export const setSmartDraft = (d: SmartDraft) => { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* ignore */ } };
export const takeSmartDraft = (): SmartDraft | null => {
  try { const s = sessionStorage.getItem(DRAFT_KEY); if (!s) return null; sessionStorage.removeItem(DRAFT_KEY); return JSON.parse(s); } catch { return null; }
};
export const hasSmartDraft = () => { try { return !!sessionStorage.getItem(DRAFT_KEY); } catch { return false; } };

export async function runSmartAdd(urls: string[]): Promise<{ ok: true; listing: SmartListing; used: number; limit: number } | { ok: false; message: string; code?: string; problems?: string[] }> {
  const { data, error } = await supabase.functions.invoke('smart-add', { body: { images: urls } });
  if (!error && data?.listing) return { ok: true, listing: data.listing, used: data.used, limit: data.limit };
  let body: any = data;
  try { if (error && (error as any).context?.json) body = await (error as any).context.json(); } catch { /* fall through */ }
  return { ok: false, message: body?.error ?? 'Smart Add is not available right now. The product can still be added by hand.', code: body?.code, problems: body?.photo_problems };
}
export async function smartAddQuota(): Promise<{ used: number; limit: number } | null> {
  const { data } = await supabase.rpc('my_smart_add_quota');
  return data && typeof data.limit === 'number' ? { used: Number(data.used ?? 0), limit: data.limit } : null;
}

// ---- payouts ----
export type PayoutSummary = { shop_id: string; held: number; ready: number; in_transit: number; paid: number; weekday: number; minimum: number; hold_days: number; details_ok: boolean };
export async function payoutSummary(): Promise<PayoutSummary | null> { const { data } = await supabase.rpc('my_payout_summary'); return data ?? null; }
export async function loadBanks(): Promise<{ name: string; code: string }[]> {
  const { data, error } = await supabase.functions.invoke('payouts', { body: { action: 'banks' } });
  return error || !Array.isArray(data?.banks) ? [] : data.banks;
}
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekdayName = (n: number) => DAYS[n] ?? 'Wednesday';
export function nextPayoutDate(weekday: number, from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const today = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() + ((weekday - today + 7) % 7));
  return d;
}
const cell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n');
export const payoutStatusText: Record<string, { text: string; tone: 'ok' | 'wait' | 'bad' }> = {
  pending_approval: { text: 'Being checked', tone: 'wait' }, processing: { text: 'On its way', tone: 'wait' }, paid: { text: 'Paid', tone: 'ok' },
  failed: { text: 'Problem. Being resolved', tone: 'bad' }, cancelled: { text: 'Cancelled', tone: 'bad' }, pending: { text: 'Being checked', tone: 'wait' },
};
export const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const ymd = (iso?: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : '');
export const num = (s: string) => Number(String(s).replace(/,/g, '').trim());
