'use client';
// Same behaviour tracking as the app: nothing is sent unless the visitor accepted it (see the banner in the layout).
import { supabase } from './supabase';

const CONSENT = 'eb_tracking_consent', DEVICE = 'eb_device_id';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export const getConsent = () => get(CONSENT) as 'yes' | 'no' | null;
export function deviceId() {
  let d = get(DEVICE);
  if (!d) { d = 'w_' + Math.random().toString(36).slice(2) + Date.now().toString(36); set(DEVICE, d); }
  return d;
}
export async function setConsent(v: 'yes' | 'no') {
  set(CONSENT, v);
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await supabase.from('profiles').update({ tracking_consent: v === 'yes' }).eq('id', data.user.id);
    if (v === 'yes') await supabase.rpc('claim_device_events', { p_device_id: deviceId() });
    else await supabase.rpc('delete_my_tracking_data');
  }
}
export async function track(e: { event_type: 'view' | 'search' | 'wishlist_add' | 'cart_add' | 'purchase'; product_id?: string; category_id?: string | null; duration_seconds?: number; search_query?: string }) {
  if (getConsent() !== 'yes') return;
  try {
    const { data } = await supabase.auth.getUser();
    await supabase.from('product_events').insert({ ...e, device_id: deviceId(), user_id: data.user?.id ?? null });
  } catch { /* tracking must never break the site */ }
}
export async function claimGuestEvents() {
  if (getConsent() !== 'yes') return;
  try { await supabase.rpc('claim_device_events', { p_device_id: deviceId() }); } catch { /* ignore */ }
}
