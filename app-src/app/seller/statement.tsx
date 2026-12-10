// The seller's Earnings screen: what is ready, what is on hold, what has been paid, and an export.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../src/lib/supabase';
import { useMyShop } from '../../src/lib/seller';
import { nextPayoutDate, payoutStatusText, PayoutSummary, payoutSummary, toCsv, weekdayName } from '../../src/lib/payouts';
import { ghs } from '../../src/lib/format';
import { colors, radius } from '../../src/lib/theme';
import { column } from '../../src/lib/responsive';
import { Text } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Button } from '../../src/components/ui';

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const ymd = (iso?: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : '');

export default function Statement() {
  const { shop, loading } = useMyShop();
  const [sum, setSum] = useState<PayoutSummary | null>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [tab, setTab] = useState<'sales' | 'payouts'>('sales');
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    if (!shop) return;
    const [s, l, p] = await Promise.all([
      payoutSummary(),
      supabase.from('ledger_entries').select('id,entry_type,amount,status,available_at,created_at,note,packages(id,subtotal,commission_pct,commission_amount,shop_earnings,orders(order_number))')
        .eq('shop_id', shop.id).neq('entry_type', 'payout').order('created_at', { ascending: false }).limit(200),
      supabase.from('payouts').select('id,amount,method,status,reference,created_at,paid_at,destination').eq('shop_id', shop.id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(100),
    ]);
    setSum(s); setSales(l.data ?? []); setPayouts(p.data ?? []); setBusy(false);
  }, [shop?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading || (busy && shop)) return <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />;
  if (!shop) return <Text style={{ padding: 24, color: colors.muted }}>You need an approved shop first.</Text>;

  const next = sum ? nextPayoutDate(sum.weekday) : null;
  const saleStatus = (e: any) => {
    if (e.status === 'void') return 'Cancelled';
    if (e.entry_type !== 'sale_earning') return e.entry_type === 'refund_deduction' ? 'Refund' : 'Adjustment';
    if (e.status === 'pending') return e.available_at ? `Held until ${day(e.available_at)}` : 'Waiting for delivery';
    return 'Ready for payout';
  };

  const exportCsv = async () => {
    const rows: unknown[][] = [['Type', 'Date', 'Order', 'Sale (GHS)', 'Commission %', 'Commission (GHS)', 'You earn (GHS)', 'Status']];
    sales.forEach((e) => { const k = e.packages; rows.push([e.entry_type === 'sale_earning' ? 'Sale' : e.entry_type, ymd(e.created_at), k?.orders?.order_number ?? '', k?.subtotal ?? '', k?.commission_pct ?? '', k?.commission_amount ?? '', e.amount, saleStatus(e)]); });
    rows.push([]); rows.push(['Type', 'Date', 'Method', 'Amount (GHS)', 'Status', 'Reference']);
    payouts.forEach((p) => rows.push(['Payout', ymd(p.paid_at ?? p.created_at), p.method === 'bank' ? 'Bank' : 'Mobile money', p.amount, payoutStatusText[p.status]?.text ?? p.status, p.reference ?? '']));
    try { await Share.share({ title: `${shop.name} earnings statement`, message: toCsv(rows) }); }
    catch { Alert.alert('Could not share', 'Please try again.'); }
  };

  const card = (label: string, value: number, bg: string, fg: string, hint?: string) => (
    <View style={{ flexBasis: '48%', flexGrow: 1, padding: 14, borderRadius: radius.lg, backgroundColor: bg }}>
      <Text style={{ color: fg, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: fg, fontSize: 22, fontWeight: '800', marginTop: 2 }}>{ghs(value)}</Text>
      {!!hint && <Text style={{ color: fg, fontSize: 11, marginTop: 2, opacity: 0.8 }}>{hint}</Text>}
    </View>);
  const tone = { ok: colors.success, wait: colors.goldText, bad: colors.primary } as const;

  return (
    <ScrollView contentContainerStyle={{ ...column, padding: 16, paddingBottom: 40 }} style={{ backgroundColor: colors.bg }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={colors.primary} />}>
      {sum && !sum.details_ok && (
        <Pressable onPress={() => router.push('/seller/payments')} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: radius.md, backgroundColor: colors.goldSoft, marginBottom: 12 }}>
          <Ionicons name="warning-outline" size={22} color={colors.goldText} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: colors.goldText }}>Payout details needed</Text>
            <Text style={{ color: colors.goldText, fontSize: 12, marginTop: 2 }}>Payouts cannot be sent until a mobile money or bank account is added.</Text></View>
          <Ionicons name="chevron-forward" size={18} color={colors.goldText} />
        </Pressable>)}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {card('Ready to pay out', sum?.ready ?? 0, colors.blush, colors.deep, next ? `Next payout ${weekdayName(sum!.weekday)} ${day(next.toISOString())}` : undefined)}
        {card('On hold (return period)', sum?.held ?? 0, colors.goldSoft, colors.goldText)}
        {card('On its way to you', sum?.in_transit ?? 0, colors.navySoft, colors.navy)}
        {card('Paid so far', sum?.paid ?? 0, colors.successSoft, colors.greenText)}
      </View>
      {sum && sum.ready > 0 && sum.ready < sum.minimum && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>The smallest payout is {ghs(sum.minimum)}. Your balance rolls over until it reaches that.</Text>}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button title="Payout details" variant="soft" onPress={() => router.push('/seller/payments')} style={{ flex: 1, paddingVertical: 11 }} />
        <Button title="Export" variant="outline" onPress={exportCsv} style={{ flex: 1, paddingVertical: 11 }} />
      </View>

      <View style={{ flexDirection: 'row', marginTop: 20, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {(['sales', 'payouts'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 3, borderBottomColor: tab === t ? colors.primary : 'transparent' }}>
            <Text style={{ fontWeight: '700', color: tab === t ? colors.primary : colors.muted }}>{t === 'sales' ? 'Sales' : 'Payouts'}</Text></Pressable>))}
      </View>

      {tab === 'sales' ? (<>
        {sales.map((e) => {
          const k = e.packages;
          return (
            <View key={e.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>{k?.orders?.order_number ? `Order ${k.orders.order_number}` : e.entry_type === 'sale_earning' ? 'Sale' : 'Adjustment'}</Text>
                <Text style={{ fontWeight: '700', color: Number(e.amount) < 0 ? colors.primary : colors.text }}>{ghs(e.amount)}</Text>
              </View>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{day(e.created_at)} · {saleStatus(e)}</Text>
              {e.entry_type === 'sale_earning' && !!k && <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>Sale {ghs(k.subtotal)} − commission {ghs(k.commission_amount)} ({Number(k.commission_pct)}%)</Text>}
            </View>);
        })}
        {!sales.length && <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 30 }}>Your earnings will show here once an order is delivered.</Text>}
      </>) : (<>
        {payouts.map((p) => {
          const st = payoutStatusText[p.status] ?? { text: p.status, tone: 'wait' as const };
          const d = p.destination;
          return (
            <View key={p.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>{day(p.paid_at ?? p.created_at)}</Text>
                <Text style={{ fontWeight: '700', color: colors.text }}>{ghs(p.amount)}</Text>
              </View>
              <Text style={{ color: tone[st.tone], fontSize: 12, marginTop: 2, fontWeight: '600' }}>{st.text}</Text>
              <Text style={{ color: colors.muted, fontSize: 11, marginTop: 2 }}>{d?.method === 'bank' ? `${d.bank ?? 'Bank'} ····${String(d.number ?? '').slice(-4)}` : d ? `${d.network} ····${String(d.number ?? '').slice(-4)}` : ''}</Text>
            </View>);
        })}
        {!payouts.length && <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 30 }}>No payouts yet. Payouts are sent every {weekdayName(sum?.weekday ?? 3)}.</Text>}
      </>)}
    </ScrollView>
  );
}
