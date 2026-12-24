import React from 'react';
import { FlatList, Image, Pressable, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCart } from '../../src/state/cart';
import { useAuth } from '../../src/state/auth';
import { useMaintenance, MAINTENANCE_FALLBACK } from '../../src/lib/maintenance';
import { colors, radius } from '../../src/lib/theme';
import { ghs } from '../../src/lib/format';
import { Button, Empty } from '../../src/components/ui';
import { SwipeToDelete } from '../../src/components/SwipeToDelete';
import { column } from '../../src/lib/responsive';
import { ListRowSkeleton } from '../../src/components/Skeleton';

export default function Cart() {
  const { items, subtotal, setQty, remove, ready } = useCart();
  const { session } = useAuth();
  const maint = useMaintenance();

  if (!ready) return <ListRowSkeleton count={3} />;
  if (!items.length) return <Empty icon="cart-outline" title="Your cart is empty" text="Find something you love and tap “Add to cart”." />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList data={items} keyExtractor={(i) => i.variantId} contentContainerStyle={{ ...column, padding: 12 }}
        renderItem={({ item }) => (
          <SwipeToDelete onDelete={() => remove(item.variantId)}>
          <View style={{ flexDirection: 'row', gap: 12, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.bg }}>
            <Image source={{ uri: item.image ?? undefined }} style={{ width: 80, height: 80, borderRadius: radius.sm, backgroundColor: colors.surface }} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={{ fontWeight: '600' }}>{item.title}</Text>
              {item.variantLabel !== 'Default' && <Text style={{ color: colors.muted, fontSize: 12 }}>{item.variantLabel}</Text>}
              <Text style={{ color: colors.primary, fontWeight: '800', marginTop: 4 }}>{ghs(item.price)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 14 }}>
                <Pressable onPress={() => setQty(item.variantId, item.qty - 1)} style={q}><Text style={qt}>−</Text></Pressable>
                <Text style={{ fontWeight: '700' }}>{item.qty}</Text>
                <Pressable onPress={() => setQty(item.variantId, item.qty + 1)} style={q}><Text style={qt}>+</Text></Pressable>
                <Pressable onPress={() => remove(item.variantId)} style={{ marginLeft: 'auto' }}><Text style={{ color: colors.muted }}>Remove</Text></Pressable>
              </View>
            </View>
          </View>
          </SwipeToDelete>
        )} />
      <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 12, paddingBottom: 6 }}>Swipe an item left to remove it</Text>
      <View style={{ padding: 16, borderTopWidth: 1, borderColor: colors.border, backgroundColor: '#fff' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.muted }}>Subtotal</Text><Text style={{ fontWeight: '800', fontSize: 18 }}>{ghs(subtotal)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 8, padding: 8, backgroundColor: colors.tealSoft, borderRadius: radius.sm }}>
          <Ionicons name="bicycle-outline" size={16} color={colors.teal} />
          <Text style={{ color: colors.tealText, fontSize: 12, fontWeight: '600', flex: 1 }}>Choose your delivery method and time at checkout.</Text>
        </View>
        {maint.on && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8, padding: 10, backgroundColor: colors.goldSoft, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.gold }}>
            <Ionicons name="construct" size={18} color={colors.goldText} />
            <Text style={{ color: colors.goldText, fontSize: 12, fontWeight: '600', flex: 1 }}>{maint.message || MAINTENANCE_FALLBACK}</Text>
          </View>)}
        <Button title={session ? 'Checkout' : 'Sign in to checkout'} onPress={() => router.push(session ? '/checkout' : '/login')} />
      </View>
    </View>
  );
}
const q = { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.blush, alignItems: 'center', justifyContent: 'center' } as const;
const qt = { color: colors.primary, fontWeight: '800', fontSize: 18 } as const;
