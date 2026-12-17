import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../src/lib/supabase';
import { useMyShop } from '../../src/lib/seller';
import { colors, radius } from '../../src/lib/theme';
import { ghs } from '../../src/lib/format';
import { useBottomSpace } from '../../src/components/KeyboardInset';
import { Button, Empty } from '../../src/components/ui';
import { column } from '../../src/lib/responsive';
import { ListRowSkeleton } from '../../src/components/Skeleton';

export default function SellerProducts() {
  const { bottom } = useBottomSpace();
  const { shop } = useMyShop();
  const [rows, setRows] = useState<any[]>([]);
  const [rev, setRev] = useState<Record<string, { review_count: number; unseen: number; rating_avg: number }>>({});   // product id -> reviews
  const [loading, setLoading] = useState(true);

  const PAGE = 40;
  const [q, setQ] = useState(''); const [done, setDone] = useState(false); const [more, setMore] = useState(false);
  const fetchPage = useCallback(async (from: number) => {
    let query = supabase.from('products')
      .select('id,title,price,sale_price,status,product_media(url,is_primary,position),product_variants(stock_qty,is_active)')
      .eq('shop_id', shop!.id).order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    const term = q.trim().replace(/[%,()]/g, ' ');
    if (term) query = query.ilike('title', `%${term}%`);
    return (await query).data ?? [];
  }, [shop?.id, q]);
  const load = useCallback(async () => {
    if (!shop) return;
    const got = await fetchPage(0);
    setRows(got); setDone(got.length < PAGE); setLoading(false);
    const { data: rc } = await supabase.rpc('seller_review_counts', { p_shop: shop.id });
    setRev(Object.fromEntries(((rc as any[]) ?? []).map((x) => [x.product_id, x])));
  }, [shop?.id, fetchPage]);
  useFocusEffect(useCallback(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load]));
  const loadMore = async () => {
    if (more || done || !shop) return; setMore(true);
    const got = await fetchPage(rows.length);
    setRows((cur) => { const seen = new Set(cur.map((x) => x.id)); return [...cur, ...got.filter((x: any) => !seen.has(x.id))]; });
    if (got.length < PAGE) setDone(true); setMore(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {loading ? <ListRowSkeleton count={5} /> : (
        <FlatList data={rows} onEndReached={loadMore} onEndReachedThreshold={0.6}
          ListHeaderComponent={<TextInput value={q} onChangeText={setQ} placeholder="Search your products" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, marginBottom: 10, backgroundColor: '#fff' }} />}
          ListFooterComponent={more ? <ActivityIndicator color={colors.primary} style={{ margin: 12 }} /> : null}
          keyExtractor={(p) => p.id} contentContainerStyle={{ ...column, padding: 12, paddingBottom: 90 }}
          ListEmptyComponent={<Empty icon="cube-outline" title="Your shelf is empty" text="Tap “Smart Add” and photograph a product. The listing is drafted automatically." />}
          renderItem={({ item: p }) => {
            const media = [...(p.product_media ?? [])].sort((a: any, b: any) => Number(b.is_primary) - Number(a.is_primary) || a.position - b.position)[0];
            const stock = (p.product_variants ?? []).filter((v: any) => v.is_active).reduce((n: number, v: any) => n + v.stock_qty, 0);
            const low = p.status === 'active' && stock <= 3;
            return (
              <Pressable onPress={() => router.push({ pathname: '/seller/product', params: { id: p.id } })} style={{ flexDirection: 'row', gap: 12, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: 10 }}>
                {media ? <Image source={{ uri: media.url }} style={{ width: 70, height: 70, borderRadius: radius.sm, backgroundColor: colors.surface }} />
                  : <View style={{ width: 70, height: 70, borderRadius: radius.sm, backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={24} color={colors.primary} /></View>}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ fontWeight: '700' }}>{p.title}</Text>
                  <Text style={{ marginTop: 2 }}><Text style={{ color: colors.primary, fontWeight: '800' }}>{ghs(p.sale_price ?? p.price)}</Text>
                    {p.sale_price ? <Text style={{ color: colors.muted, textDecorationLine: 'line-through' }}>  {ghs(p.price)}</Text> : null}</Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: p.status === 'active' ? colors.successSoft : colors.goldSoft }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: p.status === 'active' ? colors.greenText : colors.goldText }}>{p.status === 'active' ? 'Live' : p.status === 'draft' ? 'Hidden' : 'Archived'}</Text></View>
                    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: stock === 0 ? colors.blush : low ? colors.goldSoft : colors.navySoft }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: stock === 0 ? colors.deep : low ? colors.goldText : colors.navy }}>{stock === 0 ? 'Out of stock' : `${stock} in stock`}</Text></View>
                  </View>
                  {!!rev[p.id]?.review_count && (
                    <Pressable onPress={() => router.push({ pathname: '/seller/reviews', params: { product: p.id } })} hitSlop={6}
                      style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: rev[p.id].unseen ? colors.primary : colors.navySoft }}>
                      <Ionicons name="star" size={13} color={rev[p.id].unseen ? '#fff' : colors.gold} />
                      <Text style={{ fontSize: 12, fontWeight: '800', color: rev[p.id].unseen ? '#fff' : colors.navy }}>
                        View reviews ({rev[p.id].review_count}){rev[p.id].unseen ? ` · ${rev[p.id].unseen} new` : ''}</Text>
                    </Pressable>)}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} style={{ alignSelf: 'center' }} />
              </Pressable>);
          }} />)}
      <View style={{ position: 'absolute', left: 12, right: 12, bottom: 16 + bottom }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="✨ Smart Add" onPress={() => router.push('/seller/smart-add')} style={{ flex: 1 }} />
          <Button title="Add by hand" variant="soft" onPress={() => router.push('/seller/product')} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}
