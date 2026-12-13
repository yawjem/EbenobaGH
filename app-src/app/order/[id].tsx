import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert } from '../../src/components/Dialog';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../src/lib/supabase';
import { colors, radius } from '../../src/lib/theme';
import { dateTime, ghs, STATUS_LABEL, STATUS_TEXT, STATUS_TINT, TIMELINE } from '../../src/lib/format';
import { useCart } from '../../src/state/cart';
import { column } from '../../src/lib/responsive';
import { ReviewForm } from '../../src/components/Reviews';
import { appealReturn, myReturnOptions, myReturns, RETURN_LABEL, ReturnOption, ReturnRow } from '../../src/lib/returns';
import { Empty } from '../../src/components/ui';
import { OrderSkeleton } from '../../src/components/Skeleton';

// Tracking page: one order, one card per package ("Package 1 of 2"), each with its own live status.
export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cart = useCart();
  const [order, setOrder] = useState<any>(null);
  const [pkgs, setPkgs] = useState<any[]>([]);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [toReview, setToReview] = useState<Record<string, any>>({});   // order_item_id -> delivered item still waiting for a review
  const [rating, setRating] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [ropts, setRopts] = useState<Record<string, ReturnOption>>({}); const [rets, setRets] = useState<ReturnRow[]>([]);
  const loadReturns = async (pk: any[]) => { const [o, r] = await Promise.all([myReturnOptions(id as string), myReturns(pk.map((x) => x.id))]); setRopts(Object.fromEntries(o.map((x) => [x.package_id, x]))); setRets(r); };
  const loadReviewable = async () => { const { data } = await supabase.rpc('my_reviewable_items'); setToReview(Object.fromEntries(((data as any[]) ?? []).map((x) => [x.order_item_id, x]))); };

  const load = async () => {
    const [o, p] = await Promise.all([
      supabase.from('orders').select('*').eq('id', id).single(),
      supabase.from('packages').select('*, shops(name), order_items(*), package_status_history(status,created_at)').eq('order_id', id).order('package_index'),
    ]);
    if (!o.data) { setMissing(true); return; }
    setOrder(o.data); setPkgs(p.data ?? []); loadReviewable(); loadReturns(p.data ?? []);
    // Delivery codes: only the buyer can read these (the rider cannot).
    const ids = (p.data ?? []).map((x: any) => x.id);
    if (ids.length) {
      const { data: pn } = await supabase.from('package_pins').select('package_id,pin').in('package_id', ids);
      setPins(Object.fromEntries((pn ?? []).map((x: any) => [x.package_id, x.pin])));
    }
  };

  useEffect(() => {
    load();
    // Live updates when payment is confirmed or a seller/rider/admin changes a package status.
    const ch = supabase.channel('order-' + id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'packages', filter: `order_id=eq.${id}` }, load)
      .subscribe();
    // Safety net while waiting for payment (e.g. realtime blip): re-check every 5 seconds.
    const t = setInterval(() => { if (order?.status === 'awaiting_payment') load(); }, 5000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [id, order?.status]);

  // coming back from the damage-report screen: show the new report straight away
  useFocusEffect(React.useCallback(() => { if (order) load(); }, [order?.id]));

  // Once the order is paid, take exactly what was bought out of the on-device cart.
  useEffect(() => {
    if (order?.status === 'paid') pkgs.forEach((p) => (p.order_items ?? []).forEach((it: any) => cart.remove(it.variant_id)));
  }, [order?.status, pkgs.length]);

  if (missing) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}><Empty title="Order not found" text="This order does not exist or belongs to another account." /></View>;
  if (!order) return <OrderSkeleton />;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ ...column, padding: 16 }}>
      <Text style={{ fontSize: 22, fontWeight: '900', color: colors.navy }}>{order.order_number}</Text>
      <Text style={{ color: colors.muted }}>Placed {dateTime(order.created_at)} · Total {ghs(order.total)}</Text>
      {order.status === 'awaiting_payment' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.goldSoft }}>
          <Ionicons name="time-outline" size={20} color="#B97A00" />
          <Text style={{ flex: 1, color: '#7A5200' }}>Waiting for payment confirmation. If you already approved the MoMo prompt, this updates by itself in a few seconds.</Text>
        </View>)}
      {(order.status === 'cancelled' || order.status === 'expired') && (
        <View style={{ marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.muted }}>This order was not paid and has been cancelled.</Text></View>)}

      {pkgs.map((p, idx) => {
        const reached = new Set((p.package_status_history ?? []).map((h: any) => h.status));
        const when = Object.fromEntries((p.package_status_history ?? []).map((h: any) => [h.status, h.created_at]));
        return (
          <View key={p.id} style={{ marginTop: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, backgroundColor: colors.navySoft }}>
              <View><Text style={{ fontWeight: '800', color: colors.navy }}>Package {idx + 1} of {pkgs.length}</Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>Sold by {p.shops?.name}</Text></View>
              <View style={{ backgroundColor: STATUS_TINT(p.status), paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill }}>
                <Text style={{ fontWeight: '800', color: STATUS_TEXT(p.status), fontSize: 12 }}>{STATUS_LABEL[p.status] ?? p.status}</Text></View>
            </View>

            <View style={{ padding: 14 }}>
              {(p.order_items ?? []).map((it: any) => (
                <View key={it.id} style={{ marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    <Image source={{ uri: it.image_url ?? undefined }} style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: colors.sand }} />
                    <Text style={{ flex: 1 }} numberOfLines={2}>{it.quantity} × {it.title}</Text>
                    <Text style={{ fontWeight: '700' }}>{ghs(it.line_total)}</Text>
                  </View>
                  {toReview[it.id] && rating !== it.id && (
                    <Pressable onPress={() => setRating(it.id)} style={{ alignSelf: 'flex-start', marginTop: 6 }}>
                      <Text style={{ color: colors.primary, fontWeight: '800' }}>★ Rate this item</Text></Pressable>)}
                  {toReview[it.id] && rating === it.id && (
                    <ReviewForm item={{ ...toReview[it.id], title: it.title }} onCancel={() => setRating(null)} onDone={() => { setRating(null); loadReviewable(); }} />)}
                </View>))}

              {/* Timeline: teal = done, crimson = where it is now */}
              <View style={{ marginTop: 6 }}>
                {TIMELINE.map((s, i) => {
                  const done = reached.has(s), current = p.status === s;
                  return (
                    <View key={s} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                      <View style={{ width: 18, height: 18, borderRadius: 9, marginRight: 10, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: current ? colors.primary : done ? colors.teal : colors.border }}>
                        {done && !current && <Ionicons name="checkmark" size={12} color="#fff" />}
                      </View>
                      <Text style={{ flex: 1, color: done ? colors.text : colors.muted, fontWeight: current ? '800' : '400' }}>{STATUS_LABEL[s]}</Text>
                      {when[s] && <Text style={{ color: colors.muted, fontSize: 12 }}>{dateTime(when[s])}</Text>}
                    </View>);
                })}
              </View>

              {pins[p.id] && p.delivery_method === 'rider' && ['assigned', 'dispatched', 'in_transit'].includes(p.status) && (
                <View style={{ marginTop: 6, marginBottom: 6, padding: 14, backgroundColor: colors.goldSoft, borderRadius: radius.md, alignItems: 'center' }}>
                  <Text style={{ color: colors.goldText, fontWeight: '800' }}>Your delivery code</Text>
                  <Text style={{ fontSize: 34, fontWeight: '900', letterSpacing: 10, color: colors.navy, marginVertical: 4 }}>{pins[p.id]}</Text>
                  <Text style={{ color: colors.goldText, textAlign: 'center', fontSize: 12 }}>Tell this code to the rider only when you have your items in your hands. Never share it with anyone else.</Text>
                </View>)}

              {/* Returns: only for an item that broke in transport, proven by a live photo of the rider holding it */}
              {rets.filter((r) => r.package_id === p.id).map((r) => (
                <View key={r.id} style={{ marginTop: 8, padding: 12, borderRadius: radius.md, backgroundColor: r.status === 'rejected' ? colors.blush : colors.tealSoft }}>
                  <Text style={{ fontWeight: '800', color: colors.deep }}>Damage report: {RETURN_LABEL[r.status] ?? r.status}</Text>
                  {r.manual_review && r.status === 'requested' && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>A member of the Ebenoba GH team is reviewing the photo.</Text>}
                  {!!(r.seller_note || r.admin_note) && <Text style={{ marginTop: 4 }}>{r.admin_note || r.seller_note}</Text>}
                  {r.status === 'refunded' && r.refund_amount != null && <Text style={{ marginTop: 4, fontWeight: '700' }}>Refund: {ghs(r.refund_amount)}</Text>}
                  {r.status === 'rejected' && <Pressable onPress={async () => { const { error } = await appealReturn(r.id); if (error) return Alert.alert('Could not appeal', 'Please try again.'); load(); }} style={{ marginTop: 8 }}>
                    <Text style={{ color: colors.primary, fontWeight: '800' }}>Appeal to Ebenoba GH</Text></Pressable>}
                </View>))}
              {ropts[p.id]?.can_report && !rets.some((r) => r.package_id === p.id && !['rejected', 'closed'].includes(r.status)) && (
                <Pressable onPress={() => router.push(`/return/${p.id}`)} style={{ marginTop: 8, padding: 12, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.primary }}>
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>Item broke in transport? Report it</Text>
                  <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
                    {ropts[p.id].before_delivery ? 'Possible while the rider is delivering. A photo of the rider holding the broken item is required.'
                      : `Possible for ${ropts[p.id].minutes_left} more minute${ropts[p.id].minutes_left === 1 ? '' : 's'}. A photo of the rider holding the broken item is required.`}</Text></Pressable>)}

              {(p.courier_name || p.tracking_number) && (
                <View style={{ marginTop: 6, padding: 12, backgroundColor: colors.tealSoft, borderRadius: radius.md, flexDirection: 'row', gap: 10 }}>
                  <Ionicons name="cube-outline" size={20} color={colors.teal} />
                  <View><Text style={{ color: colors.tealText, fontWeight: '800' }}>Courier: {p.courier_name ?? '—'}</Text>
                    {p.tracking_number && <Text style={{ color: colors.tealText }}>Tracking number: {p.tracking_number}</Text>}</View>
                </View>)}
              {p.eta_from && <Text style={{ marginTop: 10, color: colors.tealText, fontWeight: '600' }}>
                <Ionicons name="calendar-outline" size={13} color={colors.teal} /> Estimated delivery: {p.eta_from}{p.eta_to ? ` – ${p.eta_to}` : ''}</Text>}
              <Text style={{ marginTop: 6, color: colors.muted, fontSize: 12 }}>Delivery fee {ghs(p.delivery_fee)}</Text>
            </View>
          </View>);
      })}
    </ScrollView>
  );
}
