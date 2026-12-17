// Reviews of the shop's products, newest first. Optional ?product=<id> shows one product only.
// The seller can read every review and post one public reply per review. Reviews are text only.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Text, TextInput } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Button, Empty } from '../../src/components/ui';
import { Stars } from '../../src/components/Reviews';
import { supabase } from '../../src/lib/supabase';
import { useMyShop } from '../../src/lib/seller';
import { colors, radius } from '../../src/lib/theme';
import { column } from '../../src/lib/responsive';
import { ListRowSkeleton } from '../../src/components/Skeleton';

const PAGE = 20;
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });

export default function SellerReviews() {
  const { shop } = useMyShop();
  const { product } = useLocalSearchParams<{ product?: string }>();
  const [rows, setRows] = useState<any[] | null>(null);
  const [done, setDone] = useState(false); const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null); const [text, setText] = useState(''); const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(async (last?: any) => {
    let q = supabase.from('reviews').select('id,rating,comment,created_at,seller_reply,products!inner(id,title,shop_id)')
      .eq('products.shop_id', shop!.id).eq('is_hidden', false)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(PAGE);
    if (typeof product === 'string' && product) q = q.eq('product_id', product);
    if (last) q = q.or(`created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id})`);
    return (await q).data ?? [];
  }, [shop?.id, product]);

  const load = useCallback(async () => {
    if (!shop) return;
    const got = await fetchPage(); setRows(got); setDone(got.length < PAGE);
    supabase.rpc('mark_reviews_seen', { p_product: typeof product === 'string' && product ? product : null });   // clears the "new" badges
  }, [shop?.id, fetchPage, product]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loadMore = async () => {
    if (more || done || !rows?.length) return; setMore(true);
    const got = await fetchPage(rows[rows.length - 1]);
    setRows((cur) => [...(cur ?? []), ...got]); setDone(got.length < PAGE); setMore(false);
  };
  const reply = async (id: string) => {
    setBusy(true);
    const { error } = await supabase.from('reviews').update({ seller_reply: text.trim() || null }).eq('id', id);
    setBusy(false);
    if (error) return Alert.alert('The reply could not be saved', error.message);
    setOpen(null); setText(''); load();
  };

  if (rows === null) return <ListRowSkeleton count={4} />;
  return (
    <FlatList data={rows} keyExtractor={(r) => r.id} onEndReached={loadMore} onEndReachedThreshold={0.6}
      style={{ backgroundColor: colors.bg }} contentContainerStyle={{ ...column, padding: 12, paddingBottom: 40 }}
      ListHeaderComponent={<Text style={{ color: colors.muted, marginBottom: 10 }}>Customers who received an item can review it. One public reply per review can be added. A polite reply builds trust.</Text>}
      ListFooterComponent={more ? <ActivityIndicator color={colors.primary} style={{ margin: 12 }} /> : null}
      ListEmptyComponent={<Empty icon="star-outline" title="No reviews yet" text="Reviews appear here once customers rate what they received." />}
      renderItem={({ item: r }) => (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginBottom: 10, backgroundColor: '#fff' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Stars value={r.rating} size={16} /><Text style={{ color: colors.muted, fontSize: 12 }}>{when(r.created_at)}</Text></View>
          <Text style={{ fontWeight: '800', marginTop: 4 }} numberOfLines={2}>{r.products?.title}</Text>
          <Text style={{ marginTop: 6, color: r.comment ? colors.text : colors.muted }}>{r.comment || 'No written comment.'}</Text>
          {!!r.seller_reply && open !== r.id && (
            <View style={{ backgroundColor: colors.navySoft, borderRadius: radius.sm, padding: 10, marginTop: 8 }}>
              <Text style={{ fontWeight: '700', color: colors.navy }}>Your reply</Text><Text>{r.seller_reply}</Text></View>)}
          {open === r.id ? (
            <View style={{ marginTop: 8 }}>
              <TextInput value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Reply publicly and politely. Never share phone numbers."
                style={{ minHeight: 70, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 10, textAlignVertical: 'top' }} />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Button title="Post reply" loading={busy} onPress={() => reply(r.id)} style={{ flex: 1 }} />
                <Button title="Cancel" variant="soft" onPress={() => setOpen(null)} style={{ flex: 1 }} /></View>
            </View>
          ) : <Text onPress={() => { setOpen(r.id); setText(r.seller_reply ?? ''); }} style={{ color: colors.primary, fontWeight: '800', marginTop: 8 }}>{r.seller_reply ? 'Edit reply' : 'Reply'}</Text>}
        </View>)} />
  );
}
