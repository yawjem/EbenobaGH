import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '../../src/lib/supabase';
import { colors, radius } from '../../src/lib/theme';
import { ProductCard, FeedProduct } from '../../src/components/ProductCard';
import { Empty } from '../../src/components/ui';
import { track } from '../../src/lib/tracking';
import { useResponsive } from '../../src/lib/responsive';
import { ProductGridSkeleton } from '../../src/components/Skeleton';

const SORTS = [
  { key: 'new', label: 'Newest' }, { key: 'low', label: 'Price ↑' }, { key: 'high', label: 'Price ↓' },
];

export default function Explore() {
  const { cols } = useResponsive();
  const params = useLocalSearchParams<{ q?: string; cat?: string }>();
  const [q, setQ] = useState(params.q ?? '');
  const [cats, setCats] = useState<any[]>([]);
  const [cat, setCat] = useState<string | null>(null);
  const [sort, setSort] = useState('new');
  const [inStock, setInStock] = useState(false);
  const [items, setItems] = useState<FeedProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { if (params.q) setQ(params.q); }, [params.q]);
  useEffect(() => { if (params.cat) setCat(params.cat); }, [params.cat]);
  useEffect(() => { supabase.from('categories').select('id,name,parent_id').order('position').then(({ data }) => setCats(data ?? [])); }, []);

  // 30 products at a time. Newest-first continues from the last product seen; price sorts continue by position.
  const PAGE = 30;
  const [done, setDone] = useState(false); const [more, setMore] = useState(false); const [failed, setFailed] = useState(false);
  const run = useRef(0);
  const args = useCallback((from: any | null, offset: number) => {
    const term = q.trim();
    const ids = cat ? [cat, ...cats.filter((c) => c.parent_id === cat).map((c) => c.id)] : null;
    return { p_q: term || null, p_categories: ids, p_in_stock: inStock, p_sort: sort, p_limit: PAGE, p_offset: sort === 'new' ? 0 : offset,
      p_before: sort === 'new' && from ? from.created_at : null, p_before_id: sort === 'new' && from ? from.id : null };
  }, [q, cat, sort, inStock, cats.length]);

  useEffect(() => {
    const t = setTimeout(async () => {
      const my = ++run.current; setLoading(true); setFailed(false); setDone(false);
      const { data, error } = await supabase.rpc('catalog_page', args(null, 0));
      if (my !== run.current) return;
      const got = ((data as any)?.items ?? []) as FeedProduct[];
      setItems(got); setDone(!!error || got.length < PAGE); setFailed(!!error); setLoading(false);
      const term = q.trim(); if (term.length > 2) track({ event_type: 'search', search_query: term });
    }, 400);
    return () => clearTimeout(t);
  }, [q, cat, sort, inStock, cats.length]);

  const loadMore = async () => {
    if (loading || more || done || !items.length) return;
    const my = run.current; setMore(true); setFailed(false);
    const { data, error } = await supabase.rpc('catalog_page', args(items[items.length - 1], items.length));
    if (my !== run.current) return;
    setMore(false);
    if (error) return setFailed(true);
    const got = ((data as any)?.items ?? []) as FeedProduct[];
    setItems((cur) => { const seen = new Set(cur.map((x) => x.id)); return [...cur, ...got.filter((x) => !seen.has(x.id))]; });
    if (got.length < PAGE) setDone(true);
  };

  const parents = cats.filter((c) => !c.parent_id);
  const chip = (label: string, active: boolean, onPress: () => void, key: string) => (
    <Pressable key={key} onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, marginRight: 8,
      backgroundColor: active ? colors.primary : colors.blush }}>
      <Text style={{ color: active ? '#fff' : colors.deep, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ padding: 12 }}>
        <TextInput value={q} onChangeText={setQ} placeholder="Search by name or description" placeholderTextColor={colors.muted}
          style={{ backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: colors.border }} />
        <FlatList horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} data={[{ id: null, name: 'All' }, ...parents]}
          keyExtractor={(c) => String(c.id)} renderItem={({ item }) => chip(item.name, cat === item.id, () => setCat(item.id), String(item.id))} />
        <FlatList horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}
          data={[...SORTS.map((s) => ({ ...s, kind: 'sort' })), { key: 'stock', label: 'In stock only', kind: 'stock' }]} keyExtractor={(s) => s.key}
          renderItem={({ item }) => item.kind === 'sort'
            ? chip(item.label, sort === item.key, () => setSort(item.key), item.key)
            : chip(item.label, inStock, () => setInStock((v) => !v), item.key)} />
      </View>
      <FlatList key={`c${cols}`} data={items} numColumns={cols} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 }}
        renderItem={({ item }) => <ProductCard p={item} />} refreshing={loading && items.length > 0} onRefresh={() => setQ((v) => v + '')}
        onEndReached={loadMore} onEndReachedThreshold={0.6} initialNumToRender={10} windowSize={7} removeClippedSubviews
        ListFooterComponent={more ? <ActivityIndicator color={colors.primary} style={{ margin: 16 }} /> : failed && items.length ? <Pressable onPress={loadMore} style={{ alignSelf: 'center', margin: 16 }}><Text style={{ color: colors.primary, fontWeight: '700' }}>Could not load more. Tap to try again</Text></Pressable> : null}
        ListEmptyComponent={loading ? <ProductGridSkeleton cols={cols} rows={3} /> : <Empty icon="search-outline" title="Nothing found" text="Try another word, or pick a category." />} />
    </View>
  );
}
