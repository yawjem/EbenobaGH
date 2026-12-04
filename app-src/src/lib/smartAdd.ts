// Smart Add on the phone: sends the uploaded pictures to the server and hands the AI's draft to the product form.
import { supabase } from './supabase';

export type SmartListing = {
  title: string | null; description: string | null; category_id: string | null; brand_name: string | null; brand_id: string | null;
  specs: { name: string; value: string }[]; variants: string[]; weight_kg: number | null; weight_evidence: string | null;
  photo_problems: string[]; confidence: 'high' | 'medium' | 'low'; missing: string[];
};
// Pictures already uploaded (public links), in the order the seller took them: 1 = product, 2 = in its box, the rest = extra views.
export type SmartDraft = { listing: SmartListing; photos: string[] };

let draft: SmartDraft | null = null;
export const setSmartDraft = (d: SmartDraft) => { draft = d; };
export const takeSmartDraft = () => { const d = draft; draft = null; return d; };

export type SmartResult = { ok: true; listing: SmartListing; used: number; limit: number } | { ok: false; message: string; code?: string; problems?: string[] };

export async function runSmartAdd(urls: string[]): Promise<SmartResult> {
  const { data, error } = await supabase.functions.invoke('smart-add', { body: { images: urls } });
  if (!error && data?.listing) return { ok: true, listing: data.listing, used: data.used, limit: data.limit };
  // a non-2xx answer carries our friendly message in the response body
  let body: any = data;
  try { if (error && (error as any).context?.json) body = await (error as any).context.json(); } catch { /* fall through */ }
  return { ok: false, message: body?.error ?? 'Smart Add is not available right now. You can still add the product by hand.', code: body?.code, problems: body?.photo_problems };
}

export async function smartAddQuota(): Promise<{ used: number; limit: number } | null> {
  const { data } = await supabase.rpc('my_smart_add_quota');
  return data && typeof data.limit === 'number' ? { used: Number(data.used ?? 0), limit: data.limit } : null;
}
