// Chat with the Ebenoba GH shopping assistant. Product cards appear in the conversation; "Add to cart" always needs a tap.
import { useBottomSpace } from '../src/components/KeyboardInset';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Text, TextInput } from '../src/components/Text';
import { Alert } from '../src/components/Dialog';
import { Button } from '../src/components/ui';
import { useAuth } from '../src/state/auth';
import { useCart } from '../src/state/cart';
import { colors, radius } from '../src/lib/theme';
import { ghs } from '../src/lib/format';
import { askAssistant, clearChat, loadChat, AssistantCard, ChatMessage } from '../src/lib/assistant';

const SUGGESTIONS = ['Help me find a phone under GH₵2,000', 'What are today\'s best deals?', 'Where is my order?', 'Suggest a gift for my mother'];

function Card({ c }: { c: AssistantCard }) {
  const cart = useCart(); const [added, setAdded] = useState(false);
  const off = c.was && c.was > c.price ? Math.round((1 - c.price / c.was) * 100) : 0;
  const canAdd = c.in_stock && !!c.variant_id && (c.stock ?? 1) > 0;
  const add = () => {
    cart.add({ variantId: c.variant_id!, productId: c.product_id, title: c.title, variantLabel: c.variant_label ?? '', price: c.price, image: c.image, stock: c.stock ?? 99, shopName: c.shop_name }, c.suggested_qty ?? 1);
    setAdded(true);
  };
  return (
    <View style={{ width: 220, marginRight: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: '#fff', overflow: 'hidden' }}>
      <Pressable onPress={() => router.push(`/product/${c.product_id}`)}>
        <Image source={{ uri: c.image ?? undefined }} style={{ width: '100%', height: 130, backgroundColor: colors.sand }} resizeMode="cover" />
        <View style={{ padding: 10 }}>
          <Text numberOfLines={2} style={{ fontWeight: '700' }}>{c.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
            <Text style={{ color: colors.primary, fontWeight: '900' }}>{ghs(c.price)}</Text>
            {off > 0 && <Text style={{ color: colors.muted, textDecorationLine: 'line-through', fontSize: 12 }}>{ghs(c.was!)}</Text>}
            {off > 0 && <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>-{off}%</Text>}
          </View>
          {c.reviews > 0 && <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>★ {Number(c.rating).toFixed(1)} ({c.reviews})</Text>}
          {!c.in_stock && <Text style={{ color: colors.primary, fontSize: 12, marginTop: 2 }}>Out of stock</Text>}
        </View>
      </Pressable>
      <View style={{ padding: 10, paddingTop: 0 }}>
        {added ? <Button title="Added. View cart" variant="soft" onPress={() => router.push('/cart')} />
          : canAdd ? <Button title={c.suggested_qty && c.suggested_qty > 1 ? `Add ${c.suggested_qty} to cart` : 'Add to cart'} onPress={add} />
          : <Button title="View product" variant="outline" onPress={() => router.push(`/product/${c.product_id}`)} />}
      </View>
    </View>
  );
}

export default function Assistant() {
  const { product_id } = useLocalSearchParams<{ product_id?: string }>();
  const { session } = useAuth();
  const [msgs, setMsgs] = useState<ChatMessage[]>([]); const [ready, setReady] = useState(false);
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [note, setNote] = useState<string | null>(null);
  const list = useRef<FlatList>(null);
  const { keyboard } = useBottomSpace();
  useEffect(() => { const t = setTimeout(() => list.current?.scrollToEnd({ animated: true }), 120); return () => clearTimeout(t); }, [keyboard]);   // keep the latest message in view when the keyboard opens or closes

  useEffect(() => { if (session) loadChat().then((m) => { setMsgs(m); setReady(true); }); else setReady(true); }, [session?.user.id]);
  const toEnd = () => setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);

  const send = useCallback(async (raw?: string) => {
    const t = (raw ?? text).trim();
    if (!t || busy) return;
    setText(''); setNote(null); setBusy(true);
    setMsgs((m) => [...m, { id: 'u' + Date.now(), role: 'user', content: t }]); toEnd();
    const r = await askAssistant(t, product_id);
    setBusy(false);
    if (r.ok) setMsgs((m) => [...m, { id: 'a' + Date.now(), role: 'assistant', content: r.reply, cards: r.cards }]);
    else { setNote(r.message); if (r.code !== 'daily_limit') setText(t); }
    toEnd();
  }, [text, busy, product_id]);

  const reset = () => Alert.alert('Clear this conversation?', 'The chat history will be deleted from this account.', [{ text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: async () => { await clearChat(session!.user.id); setMsgs([]); } }]);

  if (!session) return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.deep, textAlign: 'center' }}>Shopping assistant</Text>
      <Text style={{ color: colors.muted, textAlign: 'center', marginVertical: 12 }}>Sign in to chat with the Ebenoba GH assistant about products and orders.</Text>
      <Button title="Sign in" onPress={() => router.push('/login')} />
    </View>);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Shopping assistant', headerRight: () => msgs.length ? <Pressable onPress={reset} hitSlop={10}><Ionicons name="trash-outline" size={22} color={colors.deep} /></Pressable> : null }} />
      {!ready ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> : (
        <FlatList ref={list} keyboardShouldPersistTaps="handled" data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 12, paddingBottom: 20 }} onContentSizeChange={() => msgs.length && list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<View style={{ padding: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.deep }}>Good day. How may I help?</Text>
            <Text style={{ color: colors.muted, marginTop: 6, lineHeight: 20 }}>I can find and compare products, check delivery dates, and follow up on orders. Tell me what you are looking for.</Text>
            <View style={{ marginTop: 14, gap: 8 }}>
              {SUGGESTIONS.map((s) => <Pressable key={s} onPress={() => send(s)} style={{ padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' }}><Text style={{ color: colors.deep, fontWeight: '600' }}>{s}</Text></Pressable>)}
            </View></View>}
          renderItem={({ item: m }) => (
            <View style={{ marginBottom: 12, alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <View style={{ maxWidth: '86%', padding: 12, borderRadius: 16, borderBottomRightRadius: m.role === 'user' ? 4 : 16, borderBottomLeftRadius: m.role === 'user' ? 16 : 4,
                backgroundColor: m.role === 'user' ? colors.primary : '#fff', borderWidth: m.role === 'user' ? 0 : 1, borderColor: colors.border }}>
                <Text style={{ color: m.role === 'user' ? '#fff' : colors.text, lineHeight: 21 }} selectable>{m.content}</Text></View>
              {!!m.cards?.length && <FlatList horizontal data={m.cards} keyExtractor={(c) => c.product_id} showsHorizontalScrollIndicator={false} style={{ marginTop: 8, alignSelf: 'stretch' }} renderItem={({ item }) => <Card c={item} />} />}
            </View>)}
          ListFooterComponent={busy ? <View style={{ alignSelf: 'flex-start', padding: 12, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={colors.primary} /><Text style={{ color: colors.muted }}>Checking the catalogue…</Text></View> : null} />)}
      {!!note && <View style={{ marginHorizontal: 12, marginBottom: 6, padding: 10, borderRadius: radius.sm, backgroundColor: colors.goldSoft }}><Text style={{ color: colors.goldText }}>{note}</Text></View>}
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'flex-end' }}>
        <TextInput value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Ask about a product or an order" editable={!busy}
          style={{ flex: 1, maxHeight: 110, borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.bg }} />
        <Pressable onPress={() => send()} disabled={busy || !text.trim()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: busy || !text.trim() ? 0.45 : 1 }}>
          <Ionicons name="send" size={20} color="#fff" /></Pressable>
      </View>
    </View>
  );
}
