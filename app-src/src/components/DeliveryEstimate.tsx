// "Delivery to Kumasi: Mon 14 – Tue 15 Dec, from GH₵26". Signed-in shoppers use their default address; others pick a place (remembered on this phone).
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text, TextInput } from './Text';
import { Button } from './ui';
import { supabase } from '../lib/supabase';
import { useAuth } from '../state/auth';
import { colors, radius } from '../lib/theme';
import { ghs } from '../lib/format';

const KEY = 'eb_loc';
const REGIONS = ['Greater Accra', 'Ashanti', 'Western', 'Central', 'Eastern', 'Volta', 'Northern', 'Upper East', 'Upper West', 'Bono', 'Bono East', 'Ahafo', 'Oti', 'Savannah', 'North East', 'Western North'];
const dayName = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });
type Loc = { region: string; city: string };

export function DeliveryEstimate({ productId }: { productId: string }) {
  const { session } = useAuth();
  const [loc, setLoc] = useState<Loc | null>(null); const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Loc>({ region: 'Greater Accra', city: '' }); const [est, setEst] = useState<any>(undefined);

  useEffect(() => {
    (async () => {
      if (session) {
        const { data } = await supabase.from('addresses').select('region,city').eq('user_id', session.user.id).eq('country_code', 'GH').order('is_default', { ascending: false }).limit(1).maybeSingle();
        if (data?.region) return setLoc({ region: data.region, city: data.city ?? '' });
      }
      try { const s = await AsyncStorage.getItem(KEY); if (s) { const v = JSON.parse(s); if (v?.region) return setLoc(v); } } catch { /* ignore */ }
      setLoc(null); setEst(null);
    })();
  }, [session?.user.id]);

  useEffect(() => {
    if (!loc) return; let alive = true; setEst(undefined);
    supabase.rpc('product_delivery_estimate', { p_product: productId, p_region: loc.region, p_city: loc.city || null }).then(({ data }) => { if (alive) setEst(data ?? null); });
    return () => { alive = false; };
  }, [loc?.region, loc?.city, productId]);

  const save = async () => { const v = { region: draft.region, city: draft.city.trim() }; try { await AsyncStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } setLoc(v); setEditing(false); };
  const place = loc ? (loc.city ? `${loc.city}, ${loc.region}` : loc.region) : '';
  const note = (t: string) => <Text style={{ color: colors.muted, marginTop: 6 }}>{t}</Text>;

  return (
    <View style={{ marginTop: 8, padding: 12, backgroundColor: colors.tealSoft, borderRadius: radius.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="bicycle-outline" size={18} color={colors.teal} />
        <Text style={{ flex: 1, fontWeight: '800', color: colors.tealText }}>Delivery{place ? ` to ${place}` : ''}</Text>
        <Pressable onPress={() => { setDraft(loc ?? { region: 'Greater Accra', city: '' }); setEditing(!editing); }} hitSlop={8}>
          <Text style={{ color: colors.primary, fontWeight: '700' }}>{loc ? 'Change' : 'Choose where'}</Text></Pressable>
      </View>
      {editing && (
        <View style={{ marginTop: 10, gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {REGIONS.map((r) => (
              <Pressable key={r} onPress={() => setDraft({ ...draft, region: r })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1.5,
                borderColor: draft.region === r ? colors.primary : colors.border, backgroundColor: draft.region === r ? colors.blush : '#fff' }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: draft.region === r ? colors.primary : colors.text }}>{r}</Text></Pressable>))}
          </View>
          <TextInput value={draft.city} onChangeText={(t) => setDraft({ ...draft, city: t })} placeholder="Town / city (e.g. Kumasi)"
            style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10 }} />
          <Button title="Show delivery time" onPress={save} />
        </View>)}
      {!editing && (!loc ? note('Choose a location to see when it can arrive and what delivery costs.')
        : est === undefined ? note('Checking delivery time…')
        : est?.in_stock === false ? note('Currently out of stock.')
        : !est || est.deliverable === false ? note('Delivery to this location is not available for this item yet.')
        : (<View style={{ marginTop: 6 }}>
            <Text style={{ color: colors.tealText, fontWeight: '800' }}>{est.eta_from === est.eta_to ? `Arrives ${dayName(est.eta_from)}` : `Arrives ${dayName(est.eta_from)} – ${dayName(est.eta_to)}`}</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{est.method_label} · {est.speed_label} · delivery from {ghs(est.cheapest_fee)}. The exact fee and date are confirmed at checkout.</Text>
          </View>))}
    </View>
  );
}
