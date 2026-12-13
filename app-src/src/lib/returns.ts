// Damaged-in-transport returns. The ONLY accepted ground is an item that broke on the way, proven by a live camera photo of the
// delivery rider holding it with the rider's face clearly visible. Gallery uploads are deliberately not offered.
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

export type ReturnOption = { package_id: string; status: string; can_report: boolean; before_delivery: boolean; minutes_left: number | null; window_minutes: number };
export type ReturnRow = { id: string; package_id: string; order_item_id: string | null; status: string; seller_note: string | null; admin_note: string | null; created_at: string; manual_review: boolean; refund_amount: number | null };
export type SubmitResult = { ok: true; manual_review: boolean } | { ok: false; message: string; code?: string; problems?: string[]; canSubmitForReview?: boolean };

export async function myReturnOptions(orderId: string): Promise<ReturnOption[]> {
  const { data } = await supabase.rpc('my_return_options', { p_order: orderId });
  return (data as ReturnOption[]) ?? [];
}
export async function myReturns(packageIds: string[]): Promise<ReturnRow[]> {
  if (!packageIds.length) return [];
  const { data } = await supabase.from('return_requests').select('id,package_id,order_item_id,status,seller_note,admin_note,created_at,manual_review,refund_amount').in('package_id', packageIds).order('created_at', { ascending: false });
  return (data as ReturnRow[]) ?? [];
}
export const appealReturn = (id: string) => supabase.from('return_requests').update({ status: 'escalated' }).eq('id', id);

// Opens the camera (never the gallery). Returns base64 JPEG, or an error text.
export async function takeEvidencePhoto(): Promise<{ b64: string; uri: string } | { error: string } | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return { error: 'Camera access is switched off. Allow it in the phone settings to photograph the damage.' };
  let r: ImagePicker.ImagePickerResult;
  try { r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.4, base64: true, allowsEditing: false, exif: false }); }
  catch { return { error: 'The camera could not be opened. Please try again.' }; }
  if (r.canceled) return null;
  const a = r.assets[0];
  if (!a.base64) return { error: 'The photo could not be read. Please take it again.' };
  return { b64: a.base64, uri: a.uri };
}

export async function submitReturn(a: { packageId: string; orderItemId?: string | null; details?: string; photos: string[]; submitForReview?: boolean }): Promise<SubmitResult> {
  const { data, error } = await supabase.functions.invoke('return-request', { body: { package_id: a.packageId, order_item_id: a.orderItemId ?? null, details: a.details, photos: a.photos, submit_for_review: a.submitForReview === true } });
  if (!error && data?.ok) return { ok: true, manual_review: !!data.manual_review };
  let body: any = data;
  try { if (error && (error as any).context?.json) body = await (error as any).context.json(); } catch { /* fall through */ }
  return { ok: false, message: body?.error ?? 'The report could not be sent. Check the connection and try again.', code: body?.code, problems: body?.problems, canSubmitForReview: !!body?.can_submit_for_review };
}

export const RETURN_LABEL: Record<string, string> = { requested: 'Waiting for the shop', approved: 'Approved', rejected: 'Not approved', escalated: 'Appeal with Ebenoba GH', item_returning: 'Item on its way back', received: 'Item received', refunded: 'Refunded', closed: 'Closed' };
