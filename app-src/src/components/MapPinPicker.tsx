// "Pin your exact spot": a full-screen map with a fixed pin in the centre. Drag the map until the pin sits on the door/gate, then confirm.
// Uses OpenStreetMap through a small embedded web page, so no map key is needed. "Use my current location" asks the phone for its position.
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { Button } from './ui';
import { colors } from '../lib/theme';

export type Pin = { lat: number; lng: number; accuracy?: number | null };

const html = (lat: number, lng: number, zoom: number) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0}#pin{position:absolute;left:50%;top:50%;width:34px;height:44px;margin:-44px 0 0 -17px;z-index:1000;pointer-events:none}
#pin svg{filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}#err{position:absolute;z-index:1001;top:40%;left:10%;right:10%;text-align:center;font:14px sans-serif;color:#444}</style></head>
<body><div id="m"></div><div id="pin"><svg viewBox="0 0 34 44" width="34" height="44"><path d="M17 43C17 43 2 27 2 16a15 15 0 0 1 30 0c0 11-15 27-15 27z" fill="#D50100" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="16" r="6" fill="#fff"/></svg></div>
<script>
var map=L.map('m',{zoomControl:true}).setView([${lat},${lng}],${zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
function send(){var c=map.getCenter();window.ReactNativeWebView.postMessage(JSON.stringify({t:'move',lat:c.lat,lng:c.lng,z:map.getZoom()}));}
map.on('moveend',send);
function goTo(lat,lng,z){map.setView([lat,lng],z||18);}

</script></body></html>`;

export function MapPinPicker({ visible, start, initial, onCancel, onConfirm }: {
  visible: boolean; start: [number, number]; initial?: Pin | null; onCancel: () => void; onConfirm: (p: Pin) => void;
}) {
  const insets = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const pos = useRef<Pin | null>(initial ?? null); const zoom = useRef(initial ? 18 : 14);
  const accuracy = useRef<number | null>(initial?.accuracy ?? null); const locatedAt = useRef(0);
  const [locating, setLocating] = useState(false); const [note, setNote] = useState<string | null>(null);
  const page = useMemo(() => initial ? html(initial.lat, initial.lng, 18) : html(start[0], start[1], 14), [visible]);   // eslint-disable-line react-hooks/exhaustive-deps

  const useMine = async () => {
    setNote(null); setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setNote('Location permission was not given. Drag the map to your door instead.'); return; }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      accuracy.current = p.coords.accuracy ?? null; locatedAt.current = Date.now();
      web.current?.injectJavaScript(`goTo(${p.coords.latitude},${p.coords.longitude},18);true;`);
      if ((p.coords.accuracy ?? 0) > 80) setNote('The phone could only find you roughly. Drag the map so the pin sits exactly on your door.');
    } catch { setNote('The phone could not find your location. Drag the map to your door instead.'); }
    finally { setLocating(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 }}>
          <Pressable onPress={onCancel} hitSlop={10}><Ionicons name="close" size={26} color={colors.deep} /></Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 16, color: colors.deep }}>Pin your exact location</Text>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Drag the map so the red pin sits on your door or gate.</Text>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <WebView ref={web} originWhitelist={['*']} source={{ html: page }} javaScriptEnabled domStorageEnabled
            onMessage={(e) => { try { const m = JSON.parse(e.nativeEvent.data); if (m.t === 'move') { if (Date.now() - locatedAt.current > 3000) accuracy.current = null; pos.current = { lat: m.lat, lng: m.lng, accuracy: null }; zoom.current = m.z; if (m.z < 15) setNote('Zoom in until you can see your street, then place the pin.'); else if (note?.startsWith('Zoom')) setNote(null); } } catch { /* ignore */ } }}
            startInLoadingState renderLoading={() => <ActivityIndicator color={colors.primary} style={{ position: 'absolute', top: '45%', alignSelf: 'center' }} />} />
        </View>
        <View style={{ padding: 12, paddingBottom: 12 + insets.bottom, gap: 8, borderTopWidth: 1, borderColor: colors.border }}>
          {!!note && <Text style={{ color: colors.goldText, fontSize: 12 }}>{note}</Text>}
          <Button title={locating ? 'Finding you…' : 'Use my current location'} variant="soft" disabled={locating} onPress={useMine} />
          <Button title="Confirm this location" onPress={() => {
            if (!pos.current) return setNote('Drag the map until the red pin sits on your door, then confirm.');
            if (zoom.current < 15) return setNote('Zoom in until you can see your street, then place the pin.');
            onConfirm({ ...pos.current, accuracy: accuracy.current });
          }} />
        </View>
      </View>
    </Modal>
  );
}
