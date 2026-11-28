import React, { useCallback, useState } from 'react';
import { FlatList } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../src/lib/supabase';
import { ProductCard } from '../src/components/ProductCard';
import { Empty } from '../src/components/ui';
import { colors } from '../src/lib/theme';
import { useResponsive } from '../src/lib/responsive';
import { ProductGridSkeleton } from '../src/components/Skeleton';

export default function Wishlist() {
  const { cols } = useResponsive();
  const [items, setItems] = useState<any[] | null>(null);
  useFocusEffect(useCallback(() => {
    (async () => {
      const w = await supabase.from('wishlist_items').select('product_id').order('created_at', { ascending: false });
      const ids = (w.data ?? []).map((x: any) => x.product_id);
      if (!ids.length) return setItems([]);
      const { data } = await supabase.from('product_feed').select('id,title,price,display_price,image_url,in_stock,rating_avg,rating_count').in('id', ids);
      setItems(data ?? []);
    })();
  }, []));
  if (items === null) return <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 8 }}><ProductGridSkeleton cols={cols} rows={2} /></View>;
  return <FlatList key={`c${cols}`} style={{ backgroundColor: colors.bg }} data={items} numColumns={cols} keyExtractor={(p) => p.id} contentContainerStyle={{ padding: 8 }}
    renderItem={({ item }) => <ProductCard p={item} />} ListEmptyComponent={<Empty icon="heart-outline" title="Nothing saved yet" text="Tap the heart on any product to keep it here for later." />} />;
}
