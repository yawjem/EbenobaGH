import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Switch, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { router, useLocalSearchParams, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../src/lib/supabase';
import { pickImage, uploadImage, useMyShop } from '../../src/lib/seller';
import { colors, radius } from '../../src/lib/theme';
import { Button } from '../../src/components/ui';
import { column } from '../../src/lib/responsive';
import { SmartListing, takeSmartDraft } from '../../src/lib/smartAdd';

type Img = { id?: string; url: string; local?: string };
const MAX_VIEWS = 4;
type Variant = { id?: string; label: string; stock: string; price: string };
type Spec = { name: string; value: string };
const SALE_LENGTHS: [string, number | null][] = [['No end date', null], ['3 days', 3], ['7 days', 7], ['14 days', 14], ['30 days', 30]];
const num = (s: string) => Number(String(s).replace(/,/g, '').trim());

export default function ProductEditor() {
  const { id, smart: smartParam } = useLocalSearchParams<{ id?: string; smart?: string }>();
  const { shop, loading: shopLoading } = useMyShop();
  const [ready, setReady] = useState(!id);
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [removedImgs, setRemovedImgs] = useState<string[]>([]);
  const [removedVariants, setRemovedVariants] = useState<string[]>([]);
  const [origStatus, setOrigStatus] = useState<string | undefined>(undefined);
  const [boxImg, setBoxImg] = useState<Img | null>(null);
  const [useImg, setUseImg] = useState<Img | null>(null);
  const [f, setF] = useState({ title: '', description: '', weight: '0.5', length: '', width: '', height: '', price: '', sale_price: '', sale_days: undefined as number | null | undefined, category_id: null as string | null, brand_id: null as string | null, status: 'active', is_returnable: true });
  const [imgs, setImgs] = useState<Img[]>([]);   // the optional extra views
  const [variants, setVariants] = useState<Variant[]>([{ label: 'Default', stock: '1', price: '' }]);
  const [specs, setSpecs] = useState<Spec[]>([]);
  const [smart, setSmart] = useState<SmartListing | null>(null);     // set when Smart Add drafted this listing
  const [ai, setAi] = useState<Set<string>>(new Set());              // fields Smart Add filled and the seller has not touched yet
  const [reviewed, setReviewed] = useState(false);                   // seller confirms they checked Smart Add's draft

  // Smart Add hands over its draft once; pictures are already uploaded, so they only need linking.
  useEffect(() => {
    if (id || smartParam !== '1') return;
    const d = takeSmartDraft(); if (!d) return;
    const L = d.listing;
    setSmart(L);
    setF((p) => ({ ...p, title: L.title ?? '', description: L.description ?? '', category_id: L.category_id, brand_id: L.brand_id, weight: L.weight_kg ? String(L.weight_kg) : '' }));
    setSpecs(L.specs);
    setVariants(L.variants.length ? L.variants.map((label) => ({ label, stock: '', price: '' })) : [{ label: 'Default', stock: '', price: '' }]);
    setUseImg({ url: d.photos[0] });
    setBoxImg(d.photos[1] ? { url: d.photos[1] } : null);
    setImgs(d.photos.slice(2, 2 + MAX_VIEWS).map((url) => ({ url })));
    setAi(new Set([L.title && 'title', L.description && 'description', L.category_id && 'category', L.brand_id && 'brand', L.weight_kg && 'weight', L.specs.length && 'specs'].filter(Boolean) as string[]));
  }, []);
  const touch = (k: string) => { if (ai.has(k)) { const n = new Set(ai); n.delete(k); setAi(n); } };

  useEffect(() => {
    supabase.from('categories').select('id,name').order('name').then(({ data }) => setCats(data ?? []));
    supabase.from('brands').select('id,name').order('name').then(({ data }) => setBrands(data ?? []));
  }, []);

  useEffect(() => {
    if (!id || !shop) return;
    (async () => {
      const { data } = await supabase.from('products').select('*, product_media(id,url,position,is_primary,slot), product_variants(id,label,stock_qty,price_override,is_active)').eq('id', id).eq('shop_id', shop.id).maybeSingle();
      if (!data) { Alert.alert('Product not found'); return router.back(); }
      setOrigStatus(data.status);
      setF({ title: data.title, description: data.description ?? '', weight: String(data.weight_kg ?? 0.5), length: data.length_cm != null ? String(data.length_cm) : '', width: data.width_cm != null ? String(data.width_cm) : '', height: data.height_cm != null ? String(data.height_cm) : '', price: String(data.price), sale_price: data.sale_price ? String(data.sale_price) : '',
        sale_days: undefined, category_id: data.category_id, brand_id: data.brand_id, status: data.status, is_returnable: data.is_returnable });
      const media = [...data.product_media].sort((a: any, b: any) => a.position - b.position);
      const one = (slot: string) => { const m = media.find((x: any) => x.slot === slot); return m ? { id: m.id, url: m.url } : null; };
      setBoxImg(one('box')); setUseImg(one('in_use'));
      setImgs(media.filter((m: any) => m.slot === 'view').map((m: any) => ({ id: m.id, url: m.url })));
      const vs = data.product_variants.filter((v: any) => v.is_active).map((v: any) => ({ id: v.id, label: v.label, stock: String(v.stock_qty), price: v.price_override != null ? String(v.price_override) : '' }));
      setVariants(vs.length ? vs : [{ label: 'Default', stock: '0', price: '' }]);
      setSpecs(Object.entries(data.specs ?? {}).map(([name, value]) => ({ name, value: String(value) })));
      setReady(true);
    })();
  }, [id, shop?.id]);

  if (shopLoading || !ready) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  if (!shop) return null;

  const addImage = async () => {
    if (imgs.length >= MAX_VIEWS) return Alert.alert(`Up to ${MAX_VIEWS} extra views`);
    const uri = await pickImage(false); if (uri) setImgs([...imgs, { url: uri, local: uri }]);
  };
  // Required slots: choosing again REPLACES the picture (keeps the row id so the old one is overwritten, never deleted)
  const pickSlot = async (cur: Img | null, set: (i: Img) => void) => {
    const uri = await pickImage(false); if (uri) set({ id: cur?.id, url: uri, local: uri });
  };
  const removeImage = (i: number) => { const im = imgs[i]; if (im.id) setRemovedImgs([...removedImgs, im.id]); setImgs(imgs.filter((_, k) => k !== i)); };
  const setVar = (i: number, patch: Partial<Variant>) => setVariants(variants.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  const removeVar = (i: number) => { const v = variants[i]; if (v.id) setRemovedVariants([...removedVariants, v.id]); setVariants(variants.filter((_, k) => k !== i)); };

  const save = async () => {
    const price = num(f.price);
    const sale = f.sale_price.trim() === '' ? null : num(f.sale_price);
    if (f.title.trim().length < 2) return Alert.alert('Add a product name');
    if (!(price > 0)) return Alert.alert('Enter a price above 0');
    if (sale !== null && (!(sale > 0) || sale >= price)) return Alert.alert('Sale price must be lower than the price');
    const active = variants.filter((v) => v.label.trim());
    if (!active.length) return Alert.alert('Add at least one option (e.g. “Default”) with its stock');
    for (const v of active) {
      if (!Number.isInteger(num(v.stock)) || num(v.stock) < 0) return Alert.alert(`Check the stock for “${v.label}”`, 'Use a whole number, 0 or more.');
      if (v.price.trim() !== '' && !(num(v.price) >= 0)) return Alert.alert(`Check the price for “${v.label}”`);
    }
    const weight = num(f.weight);
    if (!(weight > 0 && weight <= 1000)) return Alert.alert('Enter the weight in kg', 'Used to price international delivery. A phone is about 0.3, a blender about 3.');
    const dimVals = [f.length, f.width, f.height].map((x) => (x.trim() === '' ? null : num(x)));
    if (dimVals.some((x) => x !== null && !(x > 0 && x <= 1000))) return Alert.alert('Check the packed size', 'Each side is a number in cm, between 0 and 1000.');
    if (dimVals.some((x) => x === null) && dimVals.some((x) => x !== null)) return Alert.alert('Packed size is incomplete', 'Fill in length, width and height, or leave all three empty.');
    if (f.status === 'active' && dimVals.some((x) => x === null)) return Alert.alert('Enter the packed size', 'Length, width and height in cm. It decides which delivery methods the customer can choose.');
    if (f.status === 'active' && (!boxImg || !useImg)) return Alert.alert('Two pictures are required', 'Add one picture of the product in its box and one out of the box or in use. Or set the product to Hidden for now.');

    setBusy(true);
    let createdNow = false; let pid: string | undefined;
    try {
      const body: any = {
        title: f.title.trim(), description: f.description.trim() || null, price, category_id: f.category_id, brand_id: f.brand_id,
        // going Live is the LAST step (after the pictures are saved), so the database can check the two required photos exist
        status: f.status === 'active' && origStatus !== 'active' ? (origStatus ?? 'draft') : f.status,
        is_returnable: f.is_returnable, weight_kg: weight, length_cm: dimVals[0], width_cm: dimVals[1], height_cm: dimVals[2],
        specs: Object.fromEntries(specs.filter((x) => x.name.trim() && x.value.trim()).map((x) => [x.name.trim(), x.value.trim()])),
        sale_price: sale,
      };
      if (sale === null) { body.sale_starts_at = null; body.sale_ends_at = null; }
      else if (f.sale_days !== undefined || !id) { body.sale_starts_at = new Date().toISOString(); body.sale_ends_at = f.sale_days ? new Date(Date.now() + f.sale_days * 86400000).toISOString() : null; }

      pid = id as string | undefined;
      if (pid) { const { error } = await supabase.from('products').update(body).eq('id', pid); if (error) throw error; }
      else { const { data, error } = await supabase.from('products').insert({ ...body, shop_id: shop.id }).select('id').single(); if (error) throw error; pid = data.id; createdNow = true; }

      // variants: update/insert; removed ones are switched off (they may belong to past orders, so they are never deleted)
      for (const v of active) {
        const row = { label: v.label.trim(), stock_qty: num(v.stock), price_override: v.price.trim() === '' ? null : num(v.price), is_active: true };
        const { error } = v.id ? await supabase.from('product_variants').update(row).eq('id', v.id) : await supabase.from('product_variants').insert({ ...row, product_id: pid });
        if (error) throw error;
      }
      if (removedVariants.length) { const { error } = await supabase.from('product_variants').update({ is_active: false }).in('id', removedVariants); if (error) throw error; }

      // pictures
      if (removedImgs.length) { const { error } = await supabase.from('product_media').delete().in('id', removedImgs); if (error) throw error; }
      // the two required pictures: replace the file on the existing row, or insert it the first time
      const saveSlot = async (im: Img | null, slot: 'box' | 'in_use', position: number) => {
        if (!im) return;
        const row: any = { position, is_primary: slot === 'in_use' };
        if (im.local) row.url = await uploadImage('product-media', `${shop.id}/${pid}`, im.local);
        else if (!im.id) row.url = im.url;     // already uploaded (Smart Add)
        const { error } = im.id ? await supabase.from('product_media').update(row).eq('id', im.id)
          : await supabase.from('product_media').insert({ ...row, product_id: pid, kind: 'image', slot });
        if (error) throw error;
      };
      await saveSlot(useImg, 'in_use', 0);
      await saveSlot(boxImg, 'box', 1);
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        if (im.id) { const { error } = await supabase.from('product_media').update({ position: 2 + i, is_primary: false }).eq('id', im.id); if (error) throw error; }
        else {
          const url = im.local ? await uploadImage('product-media', `${shop.id}/${pid}`, im.local) : im.url;
          const { error } = await supabase.from('product_media').insert({ product_id: pid, url, kind: 'image', position: 2 + i, is_primary: false, slot: 'view' }); if (error) throw error;
        }
      }
      if (body.status !== f.status) { const { error } = await supabase.from('products').update({ status: f.status }).eq('id', pid!); if (error) throw error; }
      router.back();
    } catch (e: any) {
      // A brand-new product that failed half-way is removed (its options and picture rows go with it), so retrying never leaves a duplicate.
      if (createdNow && pid) await supabase.from('products').delete().eq('id', pid);
      Alert.alert('Could not save', e.message ?? String(e));
    }
    setBusy(false);
  };

  // What is still needed before this can go Live. New products must be complete; older ones keep the checks they always had.
  const strict = !id;
  const live = variants.filter((v) => v.label.trim());
  const need: string[] = [];
  if (f.title.trim().length < 2) need.push('Product name');
  if (strict && f.description.trim().length < 10) need.push('Description');
  if (strict && !f.category_id) need.push('Category');
  if (!(num(f.weight) > 0 && num(f.weight) <= 1000)) need.push('Weight');
  if ([f.length, f.width, f.height].some((x) => !(num(x) > 0 && num(x) <= 1000))) need.push('Packed size');
  if (!(num(f.price) > 0)) need.push('Price');
  if (!live.length || live.some((v) => v.stock.trim() === '' || !Number.isInteger(num(v.stock)) || num(v.stock) < 0)) need.push('Stock for each option');
  if (!boxImg || !useImg) need.push('Two pictures');
  if (smart && !reviewed) need.push('Tick “I have checked the details”');
  const blocked = f.status === 'active' && need.length > 0;
  const flag = (name: string) => (smart && need.includes(name) ? { borderColor: colors.primary, backgroundColor: colors.blush } : null);
  const Lab = ({ name, k }: { name: string; k?: string }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 }}>
      <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 12 }}>{name}</Text>
      {!!k && ai.has(k) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.blush, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill }}><Ionicons name="sparkles" size={11} color={colors.primary} /><Text style={{ color: colors.primary, fontSize: 10, fontWeight: '700' }}>From your photos</Text></View>}
    </View>);
  const hint = (txt: string) => <Text style={{ color: colors.primary, fontSize: 12, marginTop: 4 }}>{txt}</Text>;

  const inp = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginTop: 6, backgroundColor: '#fff' } as const;
  const lab = { color: colors.muted, fontWeight: '600', fontSize: 12, marginTop: 16 } as const;
  const chip = (on: boolean) => ({ paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, borderRadius: radius.pill, backgroundColor: on ? colors.primary : colors.blush });
  const chipTxt = (on: boolean) => ({ color: on ? '#fff' : colors.deep, fontWeight: '600' as const });

  return (
    <>
      <Stack.Screen options={{ title: id ? 'Edit product' : 'Add product' }} />
      <ScrollView contentContainerStyle={{ ...column, padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.bg }}>
        {smart && (
          <View style={{ backgroundColor: colors.blush, borderRadius: radius.md, padding: 14, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name="sparkles" size={20} color={colors.primary} /><Text style={{ fontWeight: '700', color: colors.deep, flex: 1 }}>Smart Add drafted this from your pictures</Text></View>
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 6, lineHeight: 19 }}>Please read every field and fix anything that is wrong. Fields outlined in red are things it could not find, or that only you know.</Text>
            {smart.confidence === 'low' && <Text style={{ color: colors.deep, fontWeight: '700', fontSize: 13, marginTop: 6 }}>Smart Add was not very sure about this one. Check it carefully.</Text>}
            {smart.photo_problems.map((t, i) => <Text key={i} style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>• {t}</Text>)}
          </View>)}
        <Text style={lab}>Pictures</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Buyers trust products with clear photos. The first two are required to publish.</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
          {([['In the box', 'The product in its packaging', boxImg, setBoxImg], ['Out of the box / in use', 'Unpacked, or being used', useImg, setUseImg]] as const).map(([title, hint, img, set]) => (
            <Pressable key={title} onPress={() => pickSlot(img, set as any)} accessibilityRole="button" accessibilityLabel={`${title} picture`}
              style={{ flex: 1, borderRadius: radius.md, borderWidth: 1.5, borderStyle: img ? 'solid' : 'dashed', borderColor: img ? colors.border : colors.primary, backgroundColor: colors.blush, overflow: 'hidden' }}>
              {img ? <Image source={{ uri: img.url }} style={{ width: '100%', aspectRatio: 1, backgroundColor: colors.surface }} />
                : <View style={{ aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
                    <Ionicons name="camera-outline" size={30} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '700', marginTop: 4 }}>Add photo</Text></View>}
              <View style={{ padding: 8, backgroundColor: '#fff' }}>
                <Text style={{ fontWeight: '800', color: colors.deep, fontSize: 13 }}>{title} <Text style={{ color: colors.primary }}>*</Text></Text>
                <Text style={{ color: colors.muted, fontSize: 11 }}>{img ? 'Tap to replace' : hint}</Text>
              </View>
            </Pressable>))}
        </View>
        <Text style={[lab, { marginTop: 14 }]}>More views (optional, up to {MAX_VIEWS})</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          {imgs.map((im, i) => (
            <View key={im.url + i} style={{ marginRight: 10 }}>
              <Image source={{ uri: im.url }} style={{ width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.surface }} />
              <Pressable onPress={() => removeImage(i)} style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 11, padding: 3 }}><Ionicons name="close" size={14} color="#fff" /></Pressable>
            </View>))}
          {imgs.length < MAX_VIEWS && (
            <Pressable onPress={addImage} style={{ width: 96, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blush }}>
              <Ionicons name="add" size={28} color={colors.primary} /><Text style={{ color: colors.primary, fontSize: 12 }}>Add view</Text></Pressable>)}
        </ScrollView>

        <Lab name="Product name" k="title" /><TextInput style={[inp, flag('Product name')]} value={f.title} onChangeText={(v) => { touch('title'); setF({ ...f, title: v }); }} />{!!smart && need.includes('Product name') && hint('Smart Add could not find the name. Please type it.')}
        <Lab name="Description" k="description" /><TextInput style={[inp, { minHeight: 100, textAlignVertical: 'top' }, flag('Description')]} multiline value={f.description} onChangeText={(v) => { touch('description'); setF({ ...f, description: v }); }} placeholder="Size, material, what is in the box, warranty…" />{!!smart && need.includes('Description') && hint('Please write a short description (at least 10 characters).')}

        <Lab name="Weight (kg)" k="weight" />
        <TextInput style={[inp, flag('Weight')]} keyboardType="decimal-pad" value={f.weight} onChangeText={(v) => { touch('weight'); setF({ ...f, weight: v }); }} placeholder="e.g. 0.5" />{!!smart && need.includes('Weight') && hint('The weight was not printed on the box. Weigh it with its packaging and type it here.')}
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>Weight with packaging. Used to price delivery to other countries.</Text>

        <Lab name="Packed size in cm (length × width × height)" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['length', 'Length'], ['width', 'Width'], ['height', 'Height']] as const).map(([k, n]) => (
            <TextInput key={k} style={[inp, { flex: 1 }, flag('Packed size')]} keyboardType="decimal-pad" placeholder={n} value={(f as any)[k]} onChangeText={(v) => setF({ ...f, [k]: v })} />))}
        </View>
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>The product in its packaging. Ebenoba Rider is only offered for items that fit in a 55 × 45 × 45 cm box and are light enough for a rider. Larger items go by courier.</Text>

        <Lab name="Category" k="category" />{!!smart && need.includes('Category') && hint('Smart Add could not match a category. Please pick one.')}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
          {cats.map((c) => <Pressable key={c.id} onPress={() => { touch('category'); setF({ ...f, category_id: f.category_id === c.id ? null : c.id }); }} style={chip(f.category_id === c.id)}><Text style={chipTxt(f.category_id === c.id)}>{c.name}</Text></Pressable>)}
        </ScrollView>
        {brands.length > 0 && (<>
          <Lab name="Brand (optional)" k="brand" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {brands.map((b) => <Pressable key={b.id} onPress={() => setF({ ...f, brand_id: f.brand_id === b.id ? null : b.id })} style={chip(f.brand_id === b.id)}><Text style={chipTxt(f.brand_id === b.id)}>{b.name}</Text></Pressable>)}
          </ScrollView>
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>Brand missing? Ask Ebenoba GH to add it.</Text></>)}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Text style={lab}>Price (GH₵)</Text><TextInput style={[inp, flag('Price')]} keyboardType="decimal-pad" value={f.price} onChangeText={(v) => setF({ ...f, price: v })} placeholder={smart ? 'Your price' : undefined} /></View>
          <View style={{ flex: 1 }}><Text style={lab}>Sale price (optional)</Text><TextInput style={inp} keyboardType="decimal-pad" value={f.sale_price} onChangeText={(v) => setF({ ...f, sale_price: v })} placeholder="Discount" /></View>
        </View>
        {f.sale_price.trim() !== '' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
            {SALE_LENGTHS.map(([name, d]) => <Pressable key={name} onPress={() => setF({ ...f, sale_days: d })} style={chip(f.sale_days === d || (f.sale_days === undefined && !id && d === null))}><Text style={chipTxt(f.sale_days === d || (f.sale_days === undefined && !id && d === null))}>{name}</Text></Pressable>)}
          </ScrollView>)}
        {f.sale_price.trim() !== '' && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>Sale discounts are paid for by you. Customers who liked this item get a notification.{id && f.sale_days === undefined ? ' Current sale dates are kept unless you pick a length.' : ''}</Text>}

        <Text style={lab}>Options and stock</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>One option is enough (“Default”). Add more for sizes or colours.</Text>
        {variants.map((v, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <TextInput style={[inp, { flex: 2, marginTop: 0 }]} placeholder="Option (e.g. Black, XL)" value={v.label} onChangeText={(t) => setVar(i, { label: t })} />
            <TextInput style={[inp, { flex: 1, marginTop: 0 }, flag('Stock for each option') && v.stock.trim() === '' ? flag('Stock for each option') : null]} keyboardType="number-pad" placeholder="Stock" value={v.stock} onChangeText={(t) => setVar(i, { stock: t })} />
            <TextInput style={[inp, { flex: 1, marginTop: 0 }]} keyboardType="decimal-pad" placeholder="Price*" value={v.price} onChangeText={(t) => setVar(i, { price: t })} />
            {variants.length > 1 && <Pressable onPress={() => removeVar(i)}><Ionicons name="trash-outline" size={20} color={colors.muted} /></Pressable>}
          </View>))}
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>*Only fill “Price” if this option costs differently; a custom price replaces the sale price.</Text>
        <Pressable onPress={() => setVariants([...variants, { label: '', stock: '0', price: '' }])} style={{ marginTop: 8 }}><Text style={{ color: colors.primary, fontWeight: '700' }}>+ Add another option</Text></Pressable>

        <Lab name="Specifications (shown on the product page)" k="specs" />
        {specs.map((sp, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <TextInput style={[inp, { flex: 1, marginTop: 0 }]} placeholder="e.g. Capacity" value={sp.name} onChangeText={(t) => { touch('specs'); setSpecs(specs.map((x, k) => (k === i ? { ...x, name: t } : x))); }} />
            <TextInput style={[inp, { flex: 1, marginTop: 0 }]} placeholder="e.g. 1.5 L" value={sp.value} onChangeText={(t) => { touch('specs'); setSpecs(specs.map((x, k) => (k === i ? { ...x, value: t } : x))); }} />
            <Pressable onPress={() => setSpecs(specs.filter((_, k) => k !== i))}><Ionicons name="trash-outline" size={20} color={colors.muted} /></Pressable>
          </View>))}
        {specs.length < 12 && <Pressable onPress={() => setSpecs([...specs, { name: '', value: '' }])} style={{ marginTop: 8 }}><Text style={{ color: colors.primary, fontWeight: '700' }}>+ Add a detail</Text></Pressable>}

        <Text style={lab}>Visibility</Text>
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          {[['active', 'Live'], ['draft', 'Hidden'], ['archived', 'Archived']].map(([k, n]) => <Pressable key={k} onPress={() => setF({ ...f, status: k })} style={chip(f.status === k)}><Text style={chipTxt(f.status === k)}>{n}</Text></Pressable>)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
          <View style={{ flex: 1, paddingRight: 12 }}><Text style={{ fontWeight: '600' }}>Customers can return this item</Text><Text style={{ color: colors.muted, fontSize: 12 }}>Turn off for items like underwear or perishables.</Text></View>
          <Switch value={f.is_returnable} trackColor={{ true: colors.primary }} onValueChange={(v) => setF({ ...f, is_returnable: v })} />
        </View>

        {smart && (
          <Pressable onPress={() => setReviewed(!reviewed)} accessibilityRole="checkbox" accessibilityState={{ checked: reviewed }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: reviewed ? colors.success : colors.primary, backgroundColor: reviewed ? colors.successSoft : colors.blush }}>
            <Ionicons name={reviewed ? 'checkbox' : 'square-outline'} size={24} color={reviewed ? colors.success : colors.primary} />
            <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>I have checked every detail above. It is correct.</Text>
          </Pressable>)}
        {blocked && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 16, lineHeight: 18 }}>Still needed to publish: <Text style={{ fontWeight: '700', color: colors.deep }}>{need.join(', ')}</Text>. Or set Visibility to Hidden to save it as a draft.</Text>}
        <Button title={id ? 'Save changes' : f.status === 'active' ? 'Publish product' : 'Save as hidden'} loading={busy} disabled={blocked} onPress={save} style={{ marginTop: blocked ? 10 : 24 }} />
      </ScrollView>
    </>
  );
}
