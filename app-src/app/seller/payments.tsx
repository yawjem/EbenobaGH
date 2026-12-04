// "How we pay you": where the seller's money is sent. Mobile money or bank account.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../src/lib/supabase';
import { useMyShop } from '../../src/lib/seller';
import { loadBanks, payoutSummary, PayoutSummary, weekdayName } from '../../src/lib/payouts';
import { colors, radius } from '../../src/lib/theme';
import { column } from '../../src/lib/responsive';
import { Text, TextInput } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Button } from '../../src/components/ui';

const NETWORKS = ['MTN', 'Telecel', 'AT'];

export default function HowWePayYou() {
  const { shop, loading } = useMyShop();
  const [method, setMethod] = useState<'momo' | 'bank'>('momo');
  const [f, setF] = useState({ momo_network: 'MTN', momo_number: '', bank_name: '', bank_code: '', bank_account_number: '', account_name: '' });
  const [sum, setSum] = useState<PayoutSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [banks, setBanks] = useState<{ name: string; code: string }[] | null>(null);
  const [pick, setPick] = useState(false);
  const [q, setQ] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!shop) return;
    payoutSummary().then(setSum);
    supabase.from('shop_payout_details').select('*').eq('shop_id', shop.id).maybeSingle().then(({ data }) => {
      if (data) {
        setMethod(data.payout_method === 'bank' ? 'bank' : 'momo');
        setF({ momo_network: data.momo_network ?? 'MTN', momo_number: data.momo_number ?? '', bank_name: data.bank_name ?? '', bank_code: data.bank_code ?? '',
          bank_account_number: data.bank_account_number ?? '', account_name: data.account_name ?? '' });
      }
      setLoaded(true);
    });
  }, [shop?.id]);

  const openBanks = async () => {
    setPick(true);
    if (!banks) { const b = await loadBanks(); setBanks(b); if (!b.length) Alert.alert('Could not load banks', 'Check your internet and try again.'); }
  };
  const shown = useMemo(() => (banks ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase())), [banks, q]);

  if (loading || !loaded) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  if (!shop) return <Text style={{ padding: 24, color: colors.muted }}>You need an approved shop first.</Text>;

  const save = async () => {
    const name = f.account_name.trim();
    if (name.length < 3) return Alert.alert('Enter the account name', 'The name exactly as it is registered on the account.');
    let row: any = { shop_id: shop.id, payout_method: method, account_name: name };
    if (method === 'momo') {
      const num = f.momo_number.replace(/\s/g, '');
      if (!/^0\d{9}$/.test(num)) return Alert.alert('Check the MoMo number', 'Use the 10-digit number, e.g. 0241234567.');
      row = { ...row, momo_network: f.momo_network, momo_number: num };
    } else {
      const num = f.bank_account_number.replace(/\s/g, '');
      if (!f.bank_code) return Alert.alert('Choose your bank');
      if (!/^\d{6,20}$/.test(num)) return Alert.alert('Check the account number', 'Use digits only.');
      row = { ...row, bank_name: f.bank_name, bank_code: f.bank_code, bank_account_number: num };
    }
    setBusy(true);
    const { error } = await supabase.from('shop_payout_details').upsert(row);
    setBusy(false);
    if (error) return Alert.alert('Could not save', error.message);
    Alert.alert('Saved', 'We will pay you here.', [{ text: 'Great', onPress: () => router.back() }], 'success');
  };

  const inp = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginTop: 6, backgroundColor: '#fff' } as const;
  const lab = { color: colors.muted, fontWeight: '600', fontSize: 12, marginTop: 16 } as const;
  const seg = (k: 'momo' | 'bank', label: string, icon: any) => (
    <Pressable onPress={() => setMethod(k)} style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: radius.md,
      backgroundColor: method === k ? colors.primary : colors.blush }}>
      <Ionicons name={icon} size={18} color={method === k ? '#fff' : colors.primary} />
      <Text style={{ fontWeight: '700', color: method === k ? '#fff' : colors.primary }}>{label}</Text>
    </Pressable>);

  return (
    <ScrollView contentContainerStyle={{ ...column, padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.bg }}>
      <View style={{ backgroundColor: colors.blush, borderRadius: radius.md, padding: 14 }}>
        <Text style={{ fontWeight: '700', color: colors.deep }}>How you get paid</Text>
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6 }}>
          Every {weekdayName(sum?.weekday ?? 3)} we pay out what you have earned from delivered orders, once the {sum?.hold_days ?? 7}-day return period has passed.
          {sum ? ` The smallest payout is GH₵ ${sum.minimum}. Smaller balances roll over to the next week.` : ''}
        </Text>
      </View>

      <Text style={lab}>Pay me by</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>{seg('momo', 'Mobile money', 'phone-portrait-outline')}{seg('bank', 'Bank account', 'business-outline')}</View>

      {method === 'momo' ? (<>
        <Text style={lab}>Network</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {NETWORKS.map((n) => (
            <Pressable key={n} onPress={() => setF({ ...f, momo_network: n })} style={{ paddingHorizontal: 18, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: f.momo_network === n ? colors.teal : colors.tealSoft }}>
              <Text style={{ color: f.momo_network === n ? '#fff' : colors.tealText, fontWeight: '700' }}>{n}</Text></Pressable>))}
        </View>
        <Text style={lab}>Mobile money number</Text>
        <TextInput style={inp} keyboardType="phone-pad" placeholder="0241234567" value={f.momo_number} onChangeText={(v) => setF({ ...f, momo_number: v })} />
      </>) : (<>
        <Text style={lab}>Bank</Text>
        <Pressable onPress={openBanks} style={[inp, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
          <Text style={{ color: f.bank_name ? colors.text : colors.muted }}>{f.bank_name || 'Choose your bank'}</Text>
          <Ionicons name="chevron-down" size={18} color={colors.muted} />
        </Pressable>
        <Text style={lab}>Account number</Text>
        <TextInput style={inp} keyboardType="number-pad" placeholder="Account number" value={f.bank_account_number} onChangeText={(v) => setF({ ...f, bank_account_number: v })} />
      </>)}

      <Text style={lab}>Account name</Text>
      <TextInput style={inp} placeholder="Name exactly as registered" value={f.account_name} onChangeText={(v) => setF({ ...f, account_name: v })} autoCapitalize="words" />
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>If the name or number is wrong, the money cannot reach you. Please check it twice.</Text>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft }}>
        <Ionicons name="shield-checkmark-outline" size={20} color={colors.goldText} />
        <Text style={{ flex: 1, color: colors.goldText, fontSize: 12, lineHeight: 18 }}>For your protection, after you change these details we wait 48 hours before the next payout. Only you and Ebenoba GH can see them.</Text>
      </View>

      <Button title="Save" loading={busy} onPress={save} style={{ marginTop: 24 }} />

      <Modal visible={pick} animationType="slide" onRequestClose={() => setPick(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 48 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
            <TextInput style={[inp, { flex: 1, marginTop: 0 }]} placeholder="Search banks" value={q} onChangeText={setQ} autoFocus />
            <Pressable onPress={() => setPick(false)}><Text style={{ color: colors.primary, fontWeight: '700' }}>Close</Text></Pressable>
          </View>
          {banks === null ? <ActivityIndicator style={{ marginTop: 30 }} color={colors.primary} /> : (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ marginTop: 8 }}>
              {shown.map((b) => (
                <Pressable key={b.code} onPress={() => { setF({ ...f, bank_name: b.name, bank_code: b.code }); setPick(false); setQ(''); }} style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ fontWeight: f.bank_code === b.code ? '700' : '400', color: colors.text }}>{b.name}</Text></Pressable>))}
              {!shown.length && <Text style={{ padding: 20, color: colors.muted }}>No bank found.</Text>}
            </ScrollView>)}
        </View>
      </Modal>
    </ScrollView>
  );
}
