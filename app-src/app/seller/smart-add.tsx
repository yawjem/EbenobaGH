// Smart Add, step 1: take or pick up to 5 pictures. The AI reads them and drafts the listing in the next screen.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { pickImage, uploadImage, useMyShop } from '../../src/lib/seller';
import { runSmartAdd, setSmartDraft, smartAddQuota } from '../../src/lib/smartAdd';
import { colors, radius } from '../../src/lib/theme';
import { Button } from '../../src/components/ui';
import { column } from '../../src/lib/responsive';
import { Skeleton } from '../../src/components/Skeleton';

// The first two pictures are required for publishing anyway (out of the box, and in the box).
const SLOTS = [
  { title: 'The product', hint: 'Out of its box, or being used', required: true },
  { title: 'The box, outside', hint: 'The whole front of the packaging', required: true },
  { title: 'Writing on the box', hint: 'Close-up of the text, specs and label', required: false },
  { title: 'Inside the box', hint: 'What comes in it', required: false },
  { title: 'Anything else', hint: 'Back of the box, barcode, extra angle', required: false },
];
const STAGES = ['Uploading your pictures…', 'Reading the box…', 'Writing your listing…'];

export default function SmartAdd() {
  const { shop } = useMyShop();
  const [pics, setPics] = useState<(string | null)[]>([null, null, null, null, null]);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [quota, setQuota] = useState<{ used: number; limit: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { smartAddQuota().then(setQuota); return () => { if (timer.current) clearInterval(timer.current); }; }, []);

  const pick = async (i: number) => { const uri = await pickImage(false); if (uri) setPics((p) => p.map((x, k) => (k === i ? uri : x))); };
  const clear = (i: number) => setPics((p) => p.map((x, k) => (k === i ? null : x)));
  const ready = !!pics[0] && !!pics[1];
  const left = quota ? quota.limit - quota.used : null;

  const go = async () => {
    if (!shop || !ready) return;
    setBusy(true); setStage(0);
    try {
      const chosen = pics.filter(Boolean) as string[];
      const folder = `${shop.id}/smart-${Date.now()}`;
      const urls: string[] = [];
      for (const uri of chosen) urls.push(await uploadImage('product-media', folder, uri));
      setStage(1);
      timer.current = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 4000);
      const r = await runSmartAdd(urls);
      if (timer.current) clearInterval(timer.current);
      if (!r.ok) {
        setBusy(false);
        return Alert.alert(r.code === 'limit_reached' ? 'No free Smart Adds left' : 'Smart Add could not finish', r.message + (r.problems?.length ? `\n\nTip: ${r.problems.join('. ')}.` : ''), undefined, 'warn');
      }
      setSmartDraft({ listing: r.listing, photos: urls });
      router.replace({ pathname: '/seller/product', params: { smart: '1' } });
    } catch (e: any) {
      if (timer.current) clearInterval(timer.current);
      setBusy(false);
      Alert.alert('Could not upload your pictures', e?.message ?? 'Check your internet and try again.');
    }
  };

  if (busy) return (
    <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24, ...column }}>
      <Stack.Screen options={{ title: 'Smart Add' }} />
      <View style={{ alignItems: 'center', marginTop: 30 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="sparkles" size={34} color={colors.primary} /></View>
        <Text style={{ fontWeight: '700', fontSize: 18, color: colors.text, marginTop: 16 }}>{STAGES[stage]}</Text>
        <Text style={{ color: colors.muted, marginTop: 6, textAlign: 'center' }}>This usually takes 10 to 20 seconds.</Text>
      </View>
      <View style={{ marginTop: 30 }}><Skeleton h={18} w="70%" /><Skeleton h={12} style={{ marginTop: 14 }} /><Skeleton h={12} w="90%" style={{ marginTop: 8 }} /><Skeleton h={12} w="60%" style={{ marginTop: 8 }} /><Skeleton h={44} r={radius.md} style={{ marginTop: 20 }} /></View>
    </View>);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ ...column, padding: 16, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: 'Smart Add' }} />
      <View style={{ backgroundColor: colors.blush, borderRadius: radius.md, padding: 14, flexDirection: 'row', gap: 12 }}>
        <Ionicons name="sparkles" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: colors.deep }}>Add the pictures. The listing is drafted for you.</Text>
          <Text style={{ color: colors.muted, fontSize: 13, marginTop: 4, lineHeight: 19 }}>Smart Add reads the box and the product and drafts the name, description and details. You check everything and fill in what it could not find, like the price.</Text>
          {left !== null && <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12, marginTop: 8 }}>{left > 0 ? `${left} free Smart Add${left === 1 ? '' : 's'} left this month` : 'No free Smart Adds left this month'}</Text>}
        </View>
      </View>

      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 12, marginTop: 20 }}>PICTURES (UP TO 5)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
        {SLOTS.map((s, i) => {
          const uri = pics[i];
          return (
            <Pressable key={i} onPress={() => pick(i)} accessibilityRole="button" accessibilityLabel={s.title}
              style={{ width: '48%', borderRadius: radius.md, borderWidth: 1.5, borderStyle: uri ? 'solid' : 'dashed', borderColor: uri ? colors.border : colors.primary, backgroundColor: colors.blush, overflow: 'hidden' }}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1 }} />
                : <View style={{ aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 8 }}><Ionicons name="camera-outline" size={30} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '700', marginTop: 4 }}>Add photo</Text></View>}
              {!!uri && <Pressable onPress={() => clear(i)} hitSlop={8} style={{ position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12, padding: 4 }}><Ionicons name="close" size={14} color="#fff" /></Pressable>}
              <View style={{ padding: 8, backgroundColor: '#fff' }}>
                <Text style={{ fontWeight: '700', color: colors.deep, fontSize: 13 }}>{s.title}{s.required && <Text style={{ color: colors.primary }}> *</Text>}</Text>
                <Text style={{ color: colors.muted, fontSize: 11 }}>{s.hint}</Text>
              </View>
            </Pressable>);
        })}
      </View>

      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 14, lineHeight: 18 }}>Tips: good light, no blur, and get the printed text sharp and filling the picture. If the product has no box, skip the box pictures and add close-ups of any label or tag instead.</Text>

      <Button title="Draft my listing with Smart Add" onPress={go} disabled={!ready || (left !== null && left <= 0)} style={{ marginTop: 20 }} />
      {!ready && <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 }}>Add the first two pictures to continue.</Text>}
      <Pressable onPress={() => router.replace('/seller/product')} style={{ alignSelf: 'center', marginTop: 16 }}><Text style={{ color: colors.primary, fontWeight: '600' }}>Add it by hand instead</Text></Pressable>
    </ScrollView>
  );
}
