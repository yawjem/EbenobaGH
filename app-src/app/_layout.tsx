import React, { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { Text } from '../src/components/Text';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '../src/state/auth';
import { CartProvider } from '../src/state/cart';
import { loadTrackingState, setConsent } from '../src/lib/tracking';
import { Button } from '../src/components/ui';
import { DialogHost } from '../src/components/Dialog';
import { KeyboardInsetProvider, useBottomSpace } from '../src/components/KeyboardInset';
import { OfflineGate } from '../src/components/OfflineGate';
import { OrderWatcher } from '../src/components/OrderWatcher';
import { AnimatedSplash } from '../src/components/AnimatedSplash';
import { fonts } from '../src/components/Text';
import { useFonts } from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import { colors } from '../src/lib/theme';
import { getNotifications } from '../src/lib/notifications';

export default function RootLayout() {
  return <KeyboardInsetProvider><RootInner /></KeyboardInsetProvider>;
}

function RootInner() {
  const { bottom } = useBottomSpace();
  const [askConsent, setAskConsent] = useState(false);
  const [fontsReady, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Poppins_600SemiBold, Poppins_700Bold });

  useEffect(() => {
    loadTrackingState().then((c) => { if (c === null) setAskConsent(true); });
  }, []);

  // Tapping a notification opens the order or product it is about.
  useEffect(() => {
    const Notifications = getNotifications();
    if (!Notifications) return; // Expo Go has no push
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const d: any = r.notification.request.content.data ?? {};
      if (d.kind === 'assistant') router.push('/assistant');
      else if (d.kind === 'seller_new_order' || d.kind === 'seller_orders_overdue') router.push('/seller/orders');
      else if (d.kind === 'seller_new_review') router.push({ pathname: '/seller/reviews', params: d.product_id ? { product: d.product_id } : {} });
      else if (d.kind === 'seller_approved') router.push('/shop');
      else if (d.order_id) router.push(`/order/${d.order_id}`);
      else if (d.product_id) router.push(`/product/${d.product_id}`);
    });
    return () => sub.remove();
  }, []);

  // Wait a moment for the fonts so text never flashes in a different style (if they fail to load, carry on without them).
  if (!fontsReady && !fontError) return null;

  const answer = async (v: 'yes' | 'no') => { await setConsent(v); setAskConsent(false); };

  return (
    <AuthProvider>
      <CartProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerTintColor: colors.deep, headerTitleStyle: { color: colors.text, fontFamily: fonts.heading, fontSize: 17 }, contentStyle: { backgroundColor: colors.bg, paddingBottom: bottom } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
          <Stack.Screen name="product/[id]" options={{ title: '' }} />
          <Stack.Screen name="order/[id]" options={{ title: 'Order tracking' }} />
          <Stack.Screen name="campaign/[id]" options={{ title: 'Offers' }} />
          <Stack.Screen name="checkout" options={{ title: 'Checkout' }} />
          <Stack.Screen name="login" options={{ title: 'Sign in', presentation: 'modal' }} />
          <Stack.Screen name="return/[package]" options={{ title: 'Item broke in transport' }} />
          <Stack.Screen name="assistant" options={{ title: 'Shopping assistant' }} />
          <Stack.Screen name="wishlist" options={{ title: 'Wishlist' }} />
          <Stack.Screen name="seller/apply" options={{ title: 'Sell on Ebenoba GH' }} />
          <Stack.Screen name="seller/profile" options={{ title: 'Business profile' }} />
          <Stack.Screen name="seller/products" options={{ title: 'My products' }} />
          <Stack.Screen name="seller/product" options={{ title: 'Product' }} />
          <Stack.Screen name="seller/smart-add" options={{ title: 'Smart Add' }} />
          <Stack.Screen name="seller/payments" options={{ title: 'Payout details' }} />
          <Stack.Screen name="seller/statement" options={{ title: 'Earnings' }} />
          <Stack.Screen name="seller/orders" options={{ title: 'Shop orders' }} />
          <Stack.Screen name="seller/slip" options={{ title: 'Packing slip' }} />
          <Stack.Screen name="seller/reviews" options={{ title: 'Reviews' }} />
        </Stack>
        <OfflineGate />

        <Modal visible={askConsent} transparent animationType="fade">
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
            <View style={{ backgroundColor: '#fff', padding: 20, paddingBottom: 20 + bottom, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: colors.deep }}>Better picks, fewer annoyances</Text>
              <Text style={{ color: colors.muted, marginTop: 8, lineHeight: 20 }}>
                Ebenoba GH can remember what you look at and search for, so we can recommend products you may like and
                tell you when they go on sale — never more than a few times a week. You can turn this off any time in Account.
              </Text>
              <Button title="Allow" onPress={() => answer('yes')} style={{ marginTop: 16 }} />
              <Button title="No thanks" variant="soft" onPress={() => answer('no')} style={{ marginTop: 8 }} />
            </View>
          </View>
        </Modal>
        <DialogHost />
        <OrderWatcher />
        <AnimatedSplash ready />
      </CartProvider>
    </AuthProvider>
  );
}
