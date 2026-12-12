// Star rating, review form for one delivered item, and the public review list on a product page.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text, TextInput } from './Text';
import { Button } from './ui';
import { supabase } from '../lib/supabase';
import { useAuth } from '../state/auth';
import { colors, radius } from '../lib/theme';

const LABEL = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Excellent'];
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });

export function Stars({ value, onChange, size = 16 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= Math.round(value);
        const icon = <Ionicons name={on ? 'star' : 'star-outline'} size={size} color={on ? colors.gold : colors.border} />;
        return onChange ? <Pressable key={n} onPress={() => onChange(n)} hitSlop={6} accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`}>{icon}</Pressable> : <View key={n}>{icon}</View>;
      })}
    </View>
  );
}

export function ReviewForm({ item, onDone, onCancel }: { item: { order_item_id: string; product_id: string; title?: string }; onDone: () => void; onCancel?: () => void }) {
  const { session } = useAuth();
  const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    if (!session) return;
    if (!rating) return setErr('Choose a star rating first.');
    setBusy(true); setErr(null);
    const { error } = await supabase.from('reviews').insert({ product_id: item.product_id, order_item_id: item.order_item_id, buyer_id: session.user.id, rating, comment: comment.trim() || null });
    setBusy(false);
    if (error) return setErr(error.message.includes('duplicate') ? 'This item has already been reviewed.' : 'The review could not be saved. Please try again.');
    onDone();
  };
  return (
    <View style={{ marginTop: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' }}>
      {!!item.title && <Text style={{ fontWeight: '800' }} numberOfLines={2}>{item.title}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
        <Stars value={rating} onChange={setRating} size={32} /><Text style={{ color: colors.muted }}>{LABEL[rating]}</Text></View>
      <TextInput value={comment} onChangeText={setComment} multiline maxLength={2000} placeholder="What was good or bad? (optional)"
        style={{ minHeight: 80, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, textAlignVertical: 'top' }} />
      {!!err && <Text style={{ color: colors.primary, marginTop: 6 }}>{err}</Text>}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <View style={{ flex: 1 }}><Button title="Submit review" loading={busy} onPress={send} /></View>
        {onCancel && <View style={{ flex: 1 }}><Button title="Cancel" variant="ghost" onPress={onCancel} /></View>}
      </View>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>Reviews are public and show a first name and the first letter of the last name. A review can be changed for 14 days.</Text>
    </View>
  );
}

const PAGE = 10;
export function Reviews({ productId }: { productId: string }) {
  const { session } = useAuth();
  const [sum, setSum] = useState<any>(null); const [rows, setRows] = useState<any[]>([]); const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false); const [stars, setStars] = useState<number | null>(null);
  const [mine, setMine] = useState<any[]>([]); const [writing, setWriting] = useState(false); const [tick, setTick] = useState(0);

  const load = useCallback(async (reset: boolean) => {
    setBusy(true);
    const last = reset ? null : rows[rows.length - 1];
    const { data } = await supabase.rpc('product_reviews', { p_product: productId, p_limit: PAGE, p_before: last?.created_at ?? null, p_before_id: last?.id ?? null, p_stars: stars });
    const got = (data as any[]) ?? [];
    setRows((cur) => (reset ? got : [...cur, ...got])); setDone(got.length < PAGE); setBusy(false);
  }, [productId, stars, rows]);

  useEffect(() => { supabase.rpc('product_review_summary', { p_product: productId }).then(({ data }) => setSum(data)); }, [productId, tick]);
  useEffect(() => { load(true); /* eslint-disable-next-line */ }, [productId, stars, tick]);
  useEffect(() => { if (session) supabase.rpc('my_reviewable_items', { p_product: productId }).then(({ data }) => setMine((data as any[]) ?? [])); else setMine([]); }, [session?.user.id, productId, tick]);

  const count = Number(sum?.count ?? 0);
  return (
    <View style={{ marginTop: 24 }}>
      <Text style={{ fontWeight: '800', color: colors.deep, fontSize: 16 }}>Customer reviews</Text>
      {mine.length > 0 && !writing && (
        <Pressable onPress={() => setWriting(true)} style={{ marginTop: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.goldSoft }}>
          <Text style={{ color: colors.goldText, fontWeight: '700' }}>You received this item. Tap to write a review.</Text></Pressable>)}
      {writing && mine[0] && <ReviewForm item={mine[0]} onCancel={() => setWriting(false)} onDone={() => { setWriting(false); setTick((t) => t + 1); }} />}
      {count === 0 ? <Text style={{ color: colors.muted, marginTop: 8 }}>No reviews yet. Only customers who received the item can review it.</Text> : (<>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 10, alignItems: 'center' }}>
          <View style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 34, fontWeight: '900', color: colors.navy }}>{Number(sum.avg).toFixed(1)}</Text>
            <Stars value={Number(sum.avg)} /><Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>{count} review{count === 1 ? '' : 's'}</Text></View>
          <View style={{ flex: 1 }}>
            {[5, 4, 3, 2, 1].map((n) => { const c = Number(sum.stars?.[n] ?? 0); return (
              <Pressable key={n} onPress={() => setStars(stars === n ? null : n)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2, backgroundColor: stars === n ? colors.blush : 'transparent', borderRadius: 6 }}>
                <Text style={{ width: 22, textAlign: 'right', fontSize: 12 }}>{n}★</Text>
                <View style={{ flex: 1, height: 7, backgroundColor: colors.border, borderRadius: 99, overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${count ? (c / count) * 100 : 0}%`, backgroundColor: colors.gold }} /></View>
                <Text style={{ width: 24, color: colors.muted, fontSize: 12 }}>{c}</Text></Pressable>); })}
          </View>
        </View>
        {stars && <Pressable onPress={() => setStars(null)}><Text style={{ color: colors.primary, fontWeight: '700', marginTop: 6 }}>Showing {stars}-star reviews. Tap to show all</Text></Pressable>}
        {rows.map((r) => (
          <View key={r.id} style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: colors.border, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Stars value={r.rating} size={14} /><Text style={{ fontWeight: '700' }}>{r.name}</Text></View>
            <Text style={{ color: colors.muted, fontSize: 12 }}>{when(r.created_at)} · Verified purchase</Text>
            {!!r.comment && <Text style={{ marginTop: 6, lineHeight: 20 }}>{r.comment}</Text>}
            {!!r.seller_reply && <View style={{ marginTop: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.tealSoft }}>
              <Text style={{ fontWeight: '700', color: colors.tealText }}>Reply from the seller</Text><Text>{r.seller_reply}</Text></View>}
          </View>))}
        {!rows.length && !busy && <Text style={{ color: colors.muted, marginTop: 8 }}>No {stars}-star reviews.</Text>}
        {!done && <View style={{ marginTop: 8 }}><Button title={busy ? 'Loading…' : 'Show more reviews'} variant="ghost" disabled={busy} onPress={() => load(false)} /></View>}
      </>)}
    </View>
  );
}
