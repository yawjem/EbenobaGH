// Report an item that broke in transport. Step by step, with the live-camera photo of the rider holding the broken item.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Text, TextInput } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Button } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { submitReturn, takeEvidencePhoto } from '../../src/lib/returns';
import { colors, radius } from '../../src/lib/theme';

export default function ReturnScreen() {
  const { package: pkgId, order_item_id } = useLocalSearchParams<{ package: string; order_item_id?: string }>();
  const [items, setItems] = useState<any[]>([]); const [item, setItem] = useState<string | null>(order_item_id ?? null);
  const [main, setMain] = useState<{ b64: string; uri: string } | null>(null);
  const [extra, setExtra] = useState<{ b64: string; uri: string }[]>([]);
  const [details, setDetails] = useState(''); const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[] | null>(null); const [canReview, setCanReview] = useState(false);
  const [done, setDone] = useState<null | { manual: boolean }>(null); const [err, setErr] = useState<string | null>(null);

  useEffect(() => { supabase.from('order_items').select('id,title,quantity').eq('package_id', pkgId).then(({ data }) => { setItems(data ?? []); if (!item && data?.length === 1) setItem(data[0].id); }); }, [pkgId]);

  const shoot = async (kind: 'main' | 'extra') => {
    const r = await takeEvidencePhoto();
    if (!r) return;
    if ('error' in r) return Alert.alert('Camera', r.error);
    setProblems(null); setErr(null);
    if (kind === 'main') setMain(r); else setExtra((e) => [...e, r].slice(0, 2));
  };

  const send = async (review = false) => {
    if (!main) return setErr('Take the photo of the rider holding the broken item first.');
    if (items.length > 1 && !item) return setErr('Choose which item is broken.');
    setBusy(true); setErr(null);
    const r = await submitReturn({ packageId: pkgId!, orderItemId: item, details: details.trim(), photos: [main.b64, ...extra.map((x) => x.b64)], submitForReview: review });
    setBusy(false);
    if (r.ok) return setDone({ manual: r.manual_review });
    if (r.code === 'photo_rejected') { setProblems(r.problems ?? []); setCanReview(!!r.canSubmitForReview); setMain(null); return; }
    setErr(r.message);
  };

  if (done) return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 }}>
      <Stack.Screen options={{ title: 'Report sent' }} />
      <Ionicons name="checkmark-circle" size={64} color={colors.teal} style={{ alignSelf: 'center' }} />
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.deep, textAlign: 'center', marginTop: 12 }}>The report has been sent</Text>
      <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 21 }}>
        {done.manual ? 'A member of the Ebenoba GH team will look at the photo and reply. ' : 'The shop has been notified and will respond within 48 hours. '}
        The decision will arrive as a notification and on the order page. Please keep the item and its packaging until the case is closed.</Text>
      <View style={{ marginTop: 20 }}><Button title="Back to my order" onPress={() => router.back()} /></View>
    </View>);

  const step = (n: number, title: string, text: string) => (
    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800' }}>{n}</Text></View>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '800' }}>{title}</Text><Text style={{ color: colors.muted, lineHeight: 19 }}>{text}</Text></View></View>);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Item broke in transport' }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft, marginBottom: 14 }}>
          <Text style={{ color: colors.goldText, fontWeight: '800' }}>The only accepted reason</Text>
          <Text style={{ color: colors.goldText, marginTop: 4, lineHeight: 19 }}>Returns are accepted only when an item broke while it was being transported. The proof is a photo, taken now with this camera, of the rider holding the broken item with the rider's face clearly visible. Photos from the gallery cannot be used.</Text></View>

        {step(1, 'Stay with the rider', 'Do not give the delivery code yet if the delivery is not confirmed. The rider must still be present for the photo.')}
        {step(2, 'Ask the rider to hold the broken item', 'The rider holds it next to the face, with the broken part towards the camera. Both the face and the damage must be sharp and well lit. Helmet visors and masks must be lifted.')}
        {step(3, 'Take the photo', 'Stand a short distance away so the face, the item and the damage all fit in the picture.')}

        {items.length > 1 && (<>
          <Text style={{ fontWeight: '800', marginTop: 8, marginBottom: 6 }}>Which item is broken?</Text>
          {items.map((it) => (
            <Pressable key={it.id} onPress={() => setItem(it.id)} style={{ padding: 12, marginBottom: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: item === it.id ? colors.primary : colors.border, backgroundColor: item === it.id ? colors.blush : '#fff' }}>
              <Text style={{ fontWeight: '600' }}>{it.quantity} × {it.title}</Text></Pressable>))}
        </>)}

        {!!problems?.length && (
          <View style={{ marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.blush, borderWidth: 1, borderColor: colors.primary }}>
            <Text style={{ fontWeight: '800', color: colors.primary }}>The photo needs to be retaken</Text>
            {problems.map((p) => <Text key={p} style={{ marginTop: 4, lineHeight: 19 }}>• {p}</Text>)}
          </View>)}

        <Pressable onPress={() => shoot('main')} style={{ marginTop: 12, height: 220, borderRadius: radius.md, borderWidth: 2, borderStyle: 'dashed', borderColor: main ? colors.teal : colors.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#fff' }}>
          {main ? <Image source={{ uri: main.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : (<>
            <Ionicons name="camera" size={40} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '800', marginTop: 6 }}>Take the photo with the rider</Text></>)}
        </Pressable>
        {main && <Pressable onPress={() => shoot('main')} style={{ alignSelf: 'center', marginTop: 8 }}><Text style={{ color: colors.primary, fontWeight: '700' }}>Retake the photo</Text></Pressable>}

        <Text style={{ fontWeight: '800', marginTop: 16 }}>More photos (optional)</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>A close-up of the damage or the packaging helps the shop decide.</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {extra.map((x) => <Image key={x.uri} source={{ uri: x.uri }} style={{ width: 80, height: 80, borderRadius: radius.sm }} />)}
          {extra.length < 2 && <Pressable onPress={() => shoot('extra')} style={{ width: 80, height: 80, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}><Ionicons name="add" size={28} color={colors.muted} /></Pressable>}
        </View>

        <Text style={{ fontWeight: '800', marginTop: 16, marginBottom: 6 }}>What happened? (optional)</Text>
        <TextInput value={details} onChangeText={setDetails} multiline maxLength={1000} placeholder="e.g. The glass was cracked when the box was opened"
          style={{ minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, textAlignVertical: 'top', backgroundColor: '#fff' }} />

        {!!err && <Text style={{ color: colors.primary, marginTop: 10 }}>{err}</Text>}
        <View style={{ marginTop: 16 }}><Button title={busy ? 'Checking the photo…' : 'Send the report'} loading={busy} onPress={() => send(false)} /></View>
        {canReview && !busy && (
          <Pressable onPress={() => send(true)} style={{ marginTop: 14, alignSelf: 'center' }}>
            <Text style={{ color: colors.muted, textAlign: 'center', textDecorationLine: 'underline' }}>The photo is correct but keeps being refused. Send it to be reviewed by a person.</Text></Pressable>)}
        {busy && <ActivityIndicator style={{ display: 'none' }} />}
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 18, lineHeight: 17 }}>The photo is stored privately and seen only by the shop, Ebenoba GH support and the system that checks the photo. It is used only to decide this return.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
