import { useCallback, useState } from 'react';
import { Alert } from '../components/Dialog';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';
import { useAuth } from '../state/auth';

// The shop owned by the signed-in user (null until an admin approves their application).
export function useMyShop() {
  const { session } = useAuth();
  const [shop, setShop] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    if (!session) { setShop(null); setLoading(false); return; }
    const { data } = await supabase.from('shops').select('*').eq('owner_id', session.user.id).limit(1).maybeSingle();
    setShop(data); setLoading(false);
  }, [session?.user.id]);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { shop, loading, reload };
}

// Opens the photo library and returns a local file uri (or null if cancelled / not allowed).
// The picker hands us the picture's bytes (as base64) together with its address. We keep them here until it is uploaded,
// because reading a phone's local file back with fetch() is unreliable and can give an empty picture.
const pickedBytes = new Map<string, string>();

export async function pickImage(square = false): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) { Alert.alert('Photos are off', 'Allow photo access in your phone settings to add pictures.'); return null; }
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: square ? [1, 1] : [4, 3], base64: true });
  if (r.canceled) return null;
  const a = r.assets[0];
  if (a.base64) pickedBytes.set(a.uri, a.base64);
  return a.uri;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.subarray(0, o);
}

// Uploads to Storage and returns the public URL. The first folder MUST be the shop id:
// the storage policy only lets the shop's owner (or an admin) write there.
export async function uploadImage(bucket: 'shop-assets' | 'product-media', folder: string, uri: string): Promise<string> {
  const ext = /\.png($|\?)/i.test(uri) ? 'png' : 'jpg';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
  const b64 = pickedBytes.get(uri);
  const body: Uint8Array | ArrayBuffer = b64 ? base64ToBytes(b64) : await (await fetch(uri)).arrayBuffer();
  if (!body.byteLength) throw new Error('The picture could not be read. Please pick it again.');
  const { error } = await supabase.storage.from(bucket).upload(path, body as any, { contentType, upsert: false });
  if (error) throw new Error(error.message);
  pickedBytes.delete(uri);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export const REGIONS = ['Greater Accra', 'Ashanti', 'Western', 'Central', 'Eastern', 'Volta', 'Northern', 'Upper East', 'Upper West', 'Bono', 'Bono East', 'Ahafo', 'Oti', 'Savannah', 'North East', 'Western North'];

// Friendly messages for the database error codes raised by the seller functions.
export const friendlyError = (m: string) =>
  m.includes('application_pending') ? 'You already have an application waiting for review.'
  : m.includes('already_has_shop') ? 'You already have a shop.'
  : m.includes('missing_details') ? 'Please fill in the shop name, phone, region and city.'
  : m.includes('not_authenticated') ? 'Please sign in first.'
  : m;
