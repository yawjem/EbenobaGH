// Shows "You seem to be offline" with a Try again button when the server cannot be reached,
// and reloads the current screen by itself as soon as the connection is back.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, View } from 'react-native';
import { router, usePathname, useGlobalSearchParams } from 'expo-router';
import { Text } from './Text';
import { Button } from './ui';
import { colors } from '../lib/theme';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

// Any answer from the server (even "not allowed") proves the network works; a timeout or failure means it does not.
async function reachable(): Promise<boolean> {
  if (!URL) return true;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try { await fetch(`${URL}/auth/v1/health?t=${Date.now()}`, { method: 'GET', signal: ctl.signal }); return true; }
  catch { return false; } finally { clearTimeout(t); }
}

export function OfflineGate() {
  const [offline, setOffline] = useState(false); const [checking, setChecking] = useState(false);
  const wasOffline = useRef(false); const fails = useRef(0);
  const path = usePathname(); const params = useGlobalSearchParams();
  const here = useRef({ path, params }); here.current = { path, params };

  const check = useCallback(async () => {
    setChecking(true);
    const ok = await reachable();
    setChecking(false);
    if (ok) {
      fails.current = 0; setOffline(false);
      if (wasOffline.current) {                       // back online: open the same screen again so it loads fresh data
        wasOffline.current = false;
        try { router.replace({ pathname: here.current.path as any, params: here.current.params as any }); } catch { /* ignore */ }
      }
    } else {
      fails.current += 1;
      if (fails.current >= 2) { wasOffline.current = true; setOffline(true); }   // two misses in a row, so one slow moment does not trigger it
      else setTimeout(check, 1500);
    }
  }, []);

  useEffect(() => { check(); const s = AppState.addEventListener('change', (st) => { if (st === 'active') check(); }); return () => s.remove(); }, [check]);
  // While offline look again every 4 s; while online every 15 s, so a dropped connection is noticed without any tap.
  useEffect(() => { const i = setInterval(check, offline ? 4000 : 15000); return () => clearInterval(i); }, [offline, check]);

  if (!offline) return null;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, zIndex: 999 }}>
      <Image source={require('../../assets/offline.png')} style={{ width: 280, maxWidth: '100%', height: 187 }} resizeMode="contain" accessibilityLabel="The Ebenoba cart tipped over, with its E on the ground" />
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.deep, marginTop: 16 }}>You seem to be offline</Text>
      <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 }}>Check the mobile data or Wi-Fi connection. This page will reload by itself once the internet is back.</Text>
      <View style={{ alignSelf: 'stretch', marginTop: 20 }}><Button title={checking ? 'Checking…' : 'Try again'} loading={checking} onPress={check} /></View>
      {checking && <ActivityIndicator style={{ display: 'none' }} />}
    </View>
  );
}
