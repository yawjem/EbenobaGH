import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, View, Pressable } from 'react-native';
import { Text, TextInput } from '../src/components/Text';
import { Alert } from '../src/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../src/lib/supabase';
import { useCart } from '../src/state/cart';
import { useAuth } from '../src/state/auth';
import { colors, radius } from '../src/lib/theme';
import { ghs } from '../src/lib/format';
import { toE164Gh, toLocalGh } from '../src/lib/phone';
import { Button } from '../src/components/ui';
import { countryName } from '../src/lib/countries';
import { column } from '../src/lib/responsive';
import { Skeleton } from '../src/components/Skeleton';
import { MapPinPicker, Pin } from '../src/components/MapPinPicker';
import { addressLine, hasPin, startPoint } from '../src/lib/address';
import { useMaintenance, MAINTENANCE_FALLBACK } from '../src/lib/maintenance';

type Opt = { method: string; method_label: string; kind: string; speed: string; speed_label: string; fee: number; min_days: number; max_days: number; eta_from?: string; eta_to?: string; available?: boolean; reason?: string | null };
const METHOD_HINT: Record<string, string> = {
  ebenoba_rider: 'Ebenoba riders. A delivery code confirms the hand-over.',
  shaq_express: 'Fast courier service within Ghana.',
  seamless: 'Courier service within Ghana.',
  fedex: 'International courier with tracking.',
};
const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });
const etaOpt = (o: { min_days: number; max_days: number; eta_from?: string; eta_to?: string }) => o.eta_from && o.eta_to ? (o.eta_from === o.eta_to ? `Arrives ${dayName(o.eta_from)}` : `Arrives ${dayName(o.eta_from)} – ${dayName(o.eta_to)}`) : eta(o.min_days, o.max_days);
const eta = (a: number, b: number) => (b === 0 ? 'Arrives today' : a === b ? `Arrives in ${a} day${a === 1 ? '' : 's'}` : `Arrives in ${a}–${b} days`);

const REGIONS = ['Greater Accra', 'Ashanti', 'Western', 'Central', 'Eastern', 'Volta', 'Northern', 'Upper East', 'Upper West', 'Bono', 'Bono East', 'Ahafo', 'Oti', 'Savannah', 'North East', 'Western North'];

export default function Checkout() {
  const cart = useCart();
  // "Buy now": ?buy=<variant>&qty=<n> checks out only that product and leaves the rest of the cart alone.
  const { buy, qty: buyQty } = useLocalSearchParams<{ buy?: string; qty?: string }>();
  const items = React.useMemo(() => buy
    ? cart.items.filter((i) => i.variantId === buy).map((i) => ({ ...i, qty: Math.max(1, Math.min(Number(buyQty) || 1, i.stock || 99)) }))
    : cart.items, [cart.items, buy, buyQty]);
  const subtotal = items.reduce((n, i) => n + i.qty * i.price, 0);
  const { session, profile } = useAuth();
  const maint = useMaintenance();
  const paused = maint.on && profile?.role !== 'admin';
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addrId, setAddrId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ recipient_name: profile?.full_name ?? '', phone: toLocalGh(profile?.phone), region: 'Ashanti', city: '', town: '', street: '', address_line1: '', address_line2: '', digital_address: '', region_text: '' });
  const [pin, setPin] = useState<Pin | null>(null);
  const [picking, setPicking] = useState<null | 'new' | string>(null);   // 'new' = the form, otherwise the id of a saved address that needs a pin
  const [busy, setBusy] = useState(false);
  const [country, setCountry] = useState('GH');
  const [countries, setCountries] = useState<string[]>([]);
  const [opts, setOpts] = useState<Opt[] | null>(null);   // null = loading
  const [method, setMethod] = useState<string | null>(null);
  const [speed, setSpeed] = useState<string | null>(null);
  const intl = country !== 'GH';

  useEffect(() => { supabase.rpc('delivery_countries').then(({ data }) => setCountries(((data as string[]) ?? []).filter((c) => c !== 'GH'))); }, []);

  // Live prices: ask the server what each delivery method and speed would cost for THIS cart and address.
  const cartKey = items.map((i) => `${i.variantId}:${i.qty}`).join(',');
  useEffect(() => {
    if (!addrId || !session) { setOpts([]); return; }
    let live = true; setOpts(null);
    supabase.rpc('delivery_quote', { p_address: addrId, p_items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })) }).then(({ data, error }) => {
      if (!live) return;
      const list: Opt[] = error ? [] : ((data as any[]) ?? []).map((o) => ({ ...o, fee: Number(o.fee) }));
      setOpts(list);
      setMethod((m) => (m && list.some((o) => o.method === m && o.available !== false) ? m : (list.find((o) => o.available !== false) ?? null)?.method ?? null));
    });
    return () => { live = false; };
  }, [addrId, cartKey, session?.user.id]);

  const methods = Array.from(new Map((opts ?? []).map((o) => [o.method, o])).values());
  const speeds = (opts ?? []).filter((o) => o.method === method);
  useEffect(() => {
    if (!speeds.length) { setSpeed(null); return; }
    setSpeed((s) => (s && speeds.some((o) => o.speed === s) ? s : (speeds.find((o) => o.speed === 'three_days') ?? speeds[0]).speed));
  }, [method, opts]);
  const chosen = speeds.find((o) => o.speed === speed) ?? null;

  const load = async () => {
    const { data } = await supabase.from('addresses').select('*').order('is_default', { ascending: false });
    setAddresses(data ?? []);
    if (data?.length) setAddrId((cur) => cur ?? data[0].id); else setAdding(true);
  };
  useEffect(() => { if (session) load(); }, [session?.user.id]);

  const saveAddress = async () => {
    if (!f.recipient_name || !f.phone || !f.city) return Alert.alert('Almost there', 'Please add your name, phone number and city so the order can be delivered.');
    let phone = f.phone.trim();
    if (!intl) {
      if (!toE164Gh(f.phone)) return Alert.alert('Check the phone number', 'Use a Ghana mobile number, e.g. 024 412 3456. The rider will call it.');
      if (!f.town.trim()) return Alert.alert('Town needed', 'Please enter the town or neighbourhood, e.g. Ahodwo or Madina.');
      if (!f.street.trim()) return Alert.alert('Street name needed', 'Please enter the street name, or the name of the road nearest to the house.');
      if (!f.address_line1.trim()) return Alert.alert('Address line 1 needed', 'Please enter the house or building number and name, e.g. House 12, Blue gate.');
      if (!pin) return Alert.alert('Pin your location', 'Tap "Pin my location on the map" and place the pin on your door. This is how the rider finds you.');
    } else {
      phone = phone.replace(/[^\d+]/g, '');
      if (phone.replace(/\D/g, '').length < 7) return Alert.alert('Check the phone number', 'Include the country code, e.g. +44 7700 900123.');
      if (!f.street.trim()) return Alert.alert('Street address needed', 'Couriers need the full street address.');
    }
    const { region_text, ...rest } = f;
    const { data, error } = await supabase.from('addresses').insert({ ...rest, phone, country_code: country, landmark: rest.address_line2 || null, lat: intl ? null : pin?.lat ?? null, lng: intl ? null : pin?.lng ?? null, pin_accuracy_m: intl ? null : pin?.accuracy ?? null, region: intl ? (region_text || f.city) : f.region, user_id: session!.user.id, is_default: addresses.length === 0 }).select().single();
    if (error) return Alert.alert('Could not save address', error.message);
    // Keep a phone on the profile so shipping SMS reach people who signed up with email.
    if (!intl && !profile?.phone) await supabase.from('profiles').update({ phone: toE164Gh(f.phone) }).eq('id', session!.user.id);
    setAdding(false); setPin(null); setAddrId(data.id); load();
  };

  const pay = async () => {
    if (paused) return Alert.alert('Checkout is paused', maint.message || MAINTENANCE_FALLBACK, undefined, 'warn');
    if (!addrId) return Alert.alert('Delivery address needed', 'Choose or add a delivery address first.');
    const sel = addresses.find((a) => a.id === addrId);
    if (sel && sel.country_code === 'GH' && !hasPin(sel)) return Alert.alert('Pin this address on the map', 'The rider needs the exact spot. Tap "Pin this address on the map" under the address.');
    if (!chosen) return Alert.alert('How would you like it delivered?', 'Pick a delivery method and a delivery time.');
    setBusy(true);
    // The server re-prices the cart, calculates delivery per package, creates the order
    // and returns a Paystack link. (Edge Function `checkout` — built next.)
    const { data, error } = await supabase.functions.invoke('checkout', {
      body: { address_id: addrId, method: chosen.method, speed: chosen.speed, items: items.map((i) => ({ variant_id: i.variantId, qty: i.qty })) },
    });
    setBusy(false);
    if (error || !data?.authorization_url) {
      let m: string | undefined = data?.error;
      if (!m && (error as any)?.context?.json) { try { m = (await (error as any).context.json())?.error; } catch { /* ignore */ } }
      if (m && /maintenance/i.test(m)) return Alert.alert('Checkout is paused', m, undefined, 'warn');
      return Alert.alert('Payment could not be started', error?.message ?? 'The payment service has not been connected.');
    }
    // The cart is only emptied once payment is confirmed (see the order screen), so a cancelled payment loses nothing.
    await WebBrowser.openBrowserAsync(data.authorization_url);
    router.replace(`/order/${data.order_id}`);
  };

  const inp = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginTop: 8, backgroundColor: '#fff' } as const;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ ...column, padding: 16 }}>
      <Text style={{ fontSize: 17, fontWeight: '800', color: colors.deep }}>Delivery address</Text>
      {addresses.map((a) => (
        <Pressable key={a.id} onPress={() => setAddrId(a.id)} style={{ marginTop: 8, padding: 12, borderRadius: radius.md, borderWidth: 1.5,
          borderColor: addrId === a.id ? colors.primary : colors.border, backgroundColor: addrId === a.id ? colors.blush : '#fff' }}>
          <Text style={{ fontWeight: '700' }}>{a.recipient_name} · {a.phone}</Text>
          <Text style={{ color: colors.muted }}>{addressLine(a, a.country_code !== 'GH' ? countryName(a.country_code) : null)}</Text>
          {!!a.address_line2 && <Text style={{ color: colors.muted, fontStyle: 'italic', marginTop: 2 }}>{a.address_line2}</Text>}
          {a.country_code === 'GH' && (hasPin(a)
            ? <Text style={{ color: colors.tealText, fontSize: 12, marginTop: 4 }}>📍 Pinned on the map</Text>
            : <Pressable onPress={() => setPicking(a.id)} style={{ marginTop: 6 }}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>📍 Pin this address on the map (needed for delivery)</Text></Pressable>)}
        </Pressable>))}
      {!adding && <Button title="Add new address" variant="soft" onPress={() => setAdding(true)} style={{ marginTop: 10 }} />}
      {adding && (
        <View style={{ marginTop: 8 }}>
          <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 12 }}>Deliver to</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
            {['GH', ...countries].map((c) => (
              <Pressable key={c} onPress={() => setCountry(c)} style={{ paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, borderRadius: radius.pill, backgroundColor: country === c ? colors.navy : colors.navySoft }}>
                <Text style={{ color: country === c ? '#fff' : colors.navy, fontWeight: '600' }}>{countryName(c)}</Text></Pressable>))}
          </ScrollView>
          {intl && <Text style={{ color: colors.tealText, fontSize: 12, marginTop: 6 }}>International orders are shipped by FedEx. Delivery price depends on weight and speed.</Text>}
          <TextInput placeholder="Recipient name" style={inp} value={f.recipient_name} onChangeText={(v) => setF({ ...f, recipient_name: v })} />
          <TextInput placeholder={intl ? 'Phone with country code (e.g. +44 7700 900123)' : 'Phone (e.g. 024xxxxxxx)'} keyboardType="phone-pad" style={inp} value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} />
          {intl ? <TextInput placeholder="State / province (optional)" style={inp} value={f.region_text} onChangeText={(v) => setF({ ...f, region_text: v })} /> : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {REGIONS.map((r) => (
              <Pressable key={r} onPress={() => setF({ ...f, region: r })} style={{ paddingHorizontal: 12, paddingVertical: 8, marginRight: 8, borderRadius: radius.pill, backgroundColor: f.region === r ? colors.primary : colors.blush }}>
                <Text style={{ color: f.region === r ? '#fff' : colors.deep }}>{r}</Text></Pressable>))}
          </ScrollView>)}
          <TextInput placeholder={intl ? 'City' : 'City (e.g. Kumasi)'} style={inp} value={f.city} onChangeText={(v) => setF({ ...f, city: v })} />
          {!intl && <TextInput placeholder="Town / neighbourhood (e.g. Ahodwo)" style={inp} value={f.town} onChangeText={(v) => setF({ ...f, town: v })} />}
          <TextInput placeholder={intl ? 'Street address' : 'Street name'} style={inp} value={f.street} onChangeText={(v) => setF({ ...f, street: v })} />
          {!intl && <TextInput placeholder="Address line 1: house / building number and name" style={inp} value={f.address_line1} onChangeText={(v) => setF({ ...f, address_line1: v })} />}
          {!intl && <TextInput placeholder="Address line 2 (optional): describe where you are, with the nearest landmarks" multiline style={{ ...inp, minHeight: 72, textAlignVertical: 'top' }} value={f.address_line2} onChangeText={(v) => setF({ ...f, address_line2: v })} />}
          {!intl && <TextInput placeholder="Ghana Post digital address (optional)" autoCapitalize="characters" style={inp} value={f.digital_address} onChangeText={(v) => setF({ ...f, digital_address: v })} />}
          {!intl && (
            <Pressable onPress={() => setPicking('new')} style={{ marginTop: 10, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: pin ? colors.navy : colors.primary, backgroundColor: pin ? colors.navySoft : colors.blush, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name={pin ? 'checkmark-circle' : 'location'} size={22} color={pin ? colors.navy : colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.deep }}>{pin ? 'Location pinned on the map' : 'Pin my location on the map'}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{pin ? 'Tap to change the pin.' : 'Required. The rider sees this exact spot.'}</Text>
              </View>
            </Pressable>)}
          <Button title="Save address" onPress={saveAddress} style={{ marginTop: 12 }} />
        </View>)}

      <Text style={{ fontSize: 17, fontWeight: '800', color: colors.deep, marginTop: 24 }}>Delivery method</Text>
      {opts === null && [0, 1, 2].map((i) => <Skeleton key={i} h={58} r={radius.md} style={{ marginTop: 8 }} />)}
      {opts !== null && !methods.length && (
        <Text style={{ color: colors.muted, marginTop: 8 }}>{addrId ? 'This order cannot be delivered to that address yet. Try another address or country.' : 'Choose an address to see delivery options.'}</Text>)}
      {methods.map((m) => {
        const blocked = m.available === false;
        const on = !blocked && method === m.method; const cheapest = Math.min(...(opts ?? []).filter((o) => o.method === m.method).map((o) => o.fee));
        return (
          <Pressable key={m.method} onPress={() => (blocked ? Alert.alert('Delivery method unavailable', m.reason ?? 'This delivery method is unavailable for your order.', undefined, 'warn') : setMethod(m.method))} accessibilityState={{ disabled: blocked }} style={{ opacity: blocked ? 0.45 : 1, marginTop: 8, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: on ? colors.teal : colors.border, backgroundColor: on ? colors.tealSoft : '#fff', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name={m.kind === 'international' ? 'airplane-outline' : 'bicycle-outline'} size={22} color={colors.teal} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{m.method_label}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{METHOD_HINT[m.method] ?? ''}</Text></View>
            <Text style={{ color: colors.tealText, fontWeight: '700', fontSize: 12 }}>{blocked ? 'Unavailable' : `from ${ghs(cheapest)}`}</Text>
          </Pressable>);
      })}

      {speeds.length > 0 && (<>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.deep, marginTop: 20 }}>Delivery time</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Faster delivery costs more. Slower delivery costs less.</Text>
        {speeds.map((o) => {
          const on = speed === o.speed;
          return (
            <Pressable key={o.speed} onPress={() => setSpeed(o.speed)} style={{ marginTop: 8, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.blush : '#fff', flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: colors.text }}>{o.speed_label}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>{etaOpt(o)}</Text></View>
              <Text style={{ fontWeight: '800', color: on ? colors.primary : colors.text }}>{ghs(o.fee)}</Text>
            </Pressable>);
        })}</>)}

      <Text style={{ fontSize: 17, fontWeight: '800', color: colors.deep, marginTop: 24 }}>Summary</Text>
      <View style={{ marginTop: 8, padding: 14, backgroundColor: colors.sand, borderRadius: radius.md, borderWidth: 1, borderColor: colors.goldSoft }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text>Items ({items.reduce((n, i) => n + i.qty, 0)}){buy ? ' · buying this item only' : ''}</Text><Text style={{ fontWeight: '700' }}>{ghs(subtotal)}</Text></View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text>Delivery{chosen ? ` · ${chosen.method_label}` : ''}</Text><Text style={{ fontWeight: '700' }}>{chosen ? ghs(chosen.fee) : '—'}</Text></View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderColor: colors.goldSoft }}>
          <Text style={{ fontWeight: '800' }}>Total</Text><Text style={{ fontWeight: '900', fontSize: 16 }}>{chosen ? ghs(subtotal + chosen.fee) : ghs(subtotal)}</Text></View>
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 6 }}>Item prices are confirmed again when you pay, so a price change never surprises you.</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 12, padding: 12, backgroundColor: colors.tealSoft, borderRadius: radius.md }}>
        <Ionicons name="shield-checkmark" size={22} color={colors.teal} />
        <Text style={{ flex: 1, color: colors.tealText, fontWeight: '600' }}>Secure payment with MTN MoMo, Telecel Cash, AT Money or card.</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}>
        <Image source={require('../assets/ase-studio.png')} style={{ width: 20, height: 20 }} resizeMode="contain" />
        <Text style={{ color: colors.muted, fontSize: 12 }}>All payments are temporarily powered by Ase Studio.</Text>
      </View>
      {paused && (
        <View style={{ marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.gold, flexDirection: 'row', gap: 10 }}>
          <Ionicons name="construct" size={22} color={colors.goldText} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: colors.goldText }}>Checkout is paused</Text>
            <Text style={{ color: colors.goldText, marginTop: 2 }}>{maint.message || MAINTENANCE_FALLBACK}</Text></View>
        </View>)}
      <Button title={chosen ? `Pay ${ghs(subtotal + chosen.fee)}` : 'Pay now'} disabled={!chosen || paused} loading={busy} onPress={pay} style={{ marginTop: 16 }} />
      <MapPinPicker visible={picking !== null} start={startPoint(picking && picking !== 'new' ? addresses.find((a) => a.id === picking)?.region : f.region, picking && picking !== 'new' ? addresses.find((a) => a.id === picking)?.city : f.city)}
        initial={picking === 'new' ? pin : null} onCancel={() => setPicking(null)}
        onConfirm={async (p) => {
          const target = picking; setPicking(null);
          if (target === 'new') setPin(p);
          else if (target) { const { error } = await supabase.from('addresses').update({ lat: p.lat, lng: p.lng, pin_accuracy_m: p.accuracy ?? null }).eq('id', target); if (error) Alert.alert('Could not save the pin', error.message); else load(); }
        }} />
    </ScrollView>
  );
}
