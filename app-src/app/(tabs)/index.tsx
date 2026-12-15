import { exploreList, homeSeed, mixHome } from '../../src/lib/homeMix';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '../../src/lib/supabase';
import { colors, radius, tileTints } from '../../src/lib/theme';
import { categoryIcon } from '../../src/lib/categoryIcon';
import { ProductCard, FeedProduct } from '../../src/components/ProductCard';
import { Section } from '../../src/components/ui';
import { useAuth } from '../../src/state/auth';
import { useResponsive } from '../../src/lib/responsive';
import { AssistantFab } from '../../src/components/AssistantFab';
import { Skeleton, ProductRowSkeleton } from '../../src/components/Skeleton';

const PAGE = 30;

export default function Home() {
  const { session } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [recommended, setRecommended] = useState<FeedProduct[]>([]);
  const [mix, setMix] = useState<ReturnType<typeof mixHome> | null>(null);
  const [q, setQ] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // "More to explore": endless scroll, 30 at a time (newest first)
  const [moreItems, setMoreItems] = useState<FeedProduct[]>([]); const [moreDone, setMoreDone] = useState(true); const [moreBusy, setMoreBusy] = useState(false);
  const busyRef = useRef(false);
  const loadMore = async () => {
    if (busyRef.current || moreDone || !moreItems.length) return;
    busyRef.current = true; setMoreBusy(true);
    const last: any = moreItems[moreItems.length - 1];
    const { data, error } = await supabase.rpc('catalog_page', { p_limit: PAGE, p_before: last.created_at, p_before_id: last.id });
    const got = ((data as any)?.items ?? []) as FeedProduct[];
    if (!error) { setMoreItems((cur) => { const seen = new Set(cur.map((x) => x.id)); return [...cur, ...got.filter((x) => !seen.has(x.id))]; }); if (got.length < PAGE) setMoreDone(true); }
    busyRef.current = false; setMoreBusy(false);
  };
  const { width: screenW } = useWindowDimensions();

  const load = async () => {
   try {
    setErr(null);
    const nowIso = new Date().toISOString();
    // Give up after 15 s instead of showing grey boxes forever.
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Timed out: the server did not answer in 15 seconds. Check your internet, and that your Supabase project is not paused.')), 15000));
    const [c, f, n, k] = await Promise.race([timeout, Promise.all([
      supabase.from('campaigns').select('id,name,banner_url').eq('is_active', true).lte('starts_at', nowIso).gte('ends_at', nowIso),
      supabase.rpc('catalog_page', { p_featured: true, p_limit: 60 }),
      supabase.rpc('catalog_page', { p_limit: 60 }),
      supabase.from('categories').select('id,name').is('parent_id', null).order('position').limit(12),
    ])]);
    const bad = [c, f, n, k].find((r: any) => r.error);
    if (bad) { console.warn('Home load error:', (bad as any).error); setErr((bad as any).error.message); }
    setCampaigns(c.data ?? []); setCats(k.data ?? []);
    const newest = ((n.data as any)?.items ?? []) as FeedProduct[];
    setMoreItems(newest); setMoreDone(newest.length < 60);
    // Rows are mixed so the same product is not repeated everywhere; the first rows to show up are built from what is already loaded.
    const seed = homeSeed(session?.user.id);
    const base = { featuredPool: (((f.data as any)?.items ?? []) as FeedProduct[]), newest, seed } as any;
    setMix(mixHome(base));
    // A few category rows for variety (a category also includes its sub-categories)
    try {
      const roots = (k.data ?? []) as { id: string; name: string }[];
      const { data: kids } = await supabase.from('categories').select('id,parent_id').in('parent_id', roots.map((x) => x.id));
      const picks = roots.map((x) => ({ ...x, ids: [x.id, ...((kids ?? []) as any[]).filter((y) => y.parent_id === x.id).map((y) => y.id)] })).slice(0, 6);
      const rows = await Promise.all(picks.map(async (x) => ({ id: x.id, name: x.name, items: (((await supabase.rpc('catalog_page', { p_categories: x.ids, p_limit: 12 })).data as any)?.items ?? []) as FeedProduct[] })));
      setMix(mixHome({ ...base, catRows: rows }));
    } catch { /* the page already works without category rows */ }
    if (session) { const r = await supabase.rpc('recommended_products', { p_limit: 10 }); setRecommended((r.data as any) ?? []); }
    else setRecommended([]);
   } catch (e: any) { console.warn('Home load failed:', e); setErr(e?.message ?? 'Could not load products.'); }
   finally { setLoaded(true); }
  };

  useFocusEffect(useCallback(() => { load(); }, [session?.user.id]));

  const { card, banner, cols } = useResponsive();
  const cellW = Math.floor((screenW - 16) / Math.max(cols, 2));
  const row = (data: FeedProduct[]) => (
    <FlatList horizontal data={data} keyExtractor={(p) => p.id} showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 8 }} renderItem={({ item }) => <ProductCard p={item} width={card} />} />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView scrollEventThrottle={250} onScroll={(e) => { const m = e.nativeEvent; if (m.contentOffset.y + m.layoutMeasurement.height > m.contentSize.height - 900) loadMore(); }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.primary} />}>
        <View style={{ paddingHorizontal: 12, paddingTop: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 44, height: 44 }} resizeMode="contain" />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 }}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search products" placeholderTextColor={colors.muted} returnKeyType="search"
              onSubmitEditing={() => router.push({ pathname: '/explore', params: { q } })} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 8 }} />
          </View>
        </View>

        {!loaded ? (
          <View>
            <Skeleton h={120} r={radius.lg} style={{ margin: 12 }} />
            <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, marginTop: 8 }}>
              {[0, 1, 2, 3, 4].map((i) => <View key={i} style={{ alignItems: 'center', width: 70 }}><Skeleton w={64} h={64} r={20} /><Skeleton h={10} w={50} style={{ marginTop: 8 }} /></View>)}
            </View>
            {[0, 1].map((i) => <View key={i} style={{ marginTop: 22 }}><Skeleton h={16} w="40%" style={{ marginLeft: 12, marginBottom: 10 }} /><ProductRowSkeleton card={card} /></View>)}
          </View>
        ) : err ? (
          <View style={{ margin: 16, padding: 18, borderRadius: radius.md, backgroundColor: colors.blush, alignItems: 'center' }}>
            <Ionicons name="cloud-offline-outline" size={32} color={colors.primary} />
            <Text style={{ fontWeight: '800', color: colors.deep, marginTop: 8 }}>Could not load products</Text>
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 6 }}>{err}</Text>
            <Pressable onPress={() => { setLoaded(false); load(); }} style={{ marginTop: 14, backgroundColor: colors.primary, paddingHorizontal: 22, paddingVertical: 10, borderRadius: radius.pill }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>Try again</Text>
            </Pressable>
          </View>
        ) : (<>
        {/* Promo banners: crimson gradient with a gold accent */}
        {campaigns.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 10 }}>
            {campaigns.map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/campaign/${c.id}`)} accessibilityRole="button" accessibilityLabel={`${c.name} offers`}>
              <LinearGradient colors={[colors.primary, colors.darkest]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={{ width: banner, height: 120, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'center', padding: 16 }}>
                {c.banner_url ? <Image source={{ uri: c.banner_url }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
                <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{c.name}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <Ionicons name="flash" size={16} color={colors.goldSoft} /><Text style={{ color: colors.goldSoft, fontWeight: '700' }}>See all offers</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.goldSoft} />
                </View>
              </LinearGradient>
              </Pressable>))}
          </ScrollView>)}

        {/* Category tiles, each with its own tint */}
        {cats.length > 0 && (
          <Section title="Shop by category">
            <FlatList horizontal data={cats} keyExtractor={(c) => c.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 12 }}
              renderItem={({ item, index }) => {
                const t = tileTints[index % tileTints.length];
                return (
                  <Pressable onPress={() => router.push({ pathname: '/explore', params: { cat: item.id } })} style={{ alignItems: 'center', width: 76 }}>
                    <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={categoryIcon(item.name) as any} size={28} color={t.fg} />
                    </View>
                    <Text numberOfLines={2} style={{ marginTop: 6, fontSize: 12, textAlign: 'center', color: colors.text }}>{item.name}</Text>
                  </Pressable>);
              }} />
          </Section>)}

        {recommended.length > 0 && <Section title="Picked for you">{row(recommended)}</Section>}

        {/* Dark navy feature band so the page has rhythm, not one flat white scroll */}
        {mix && mix.deals.length > 0 && (
          <View style={{ marginTop: 20, backgroundColor: colors.navy, paddingVertical: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, marginBottom: 8 }}>
              <Ionicons name="flame" size={20} color={colors.gold} />
              <Text style={{ fontSize: 18, fontWeight: '900', color: '#fff' }}>Hot deals</Text>
            </View>
            {row(mix.deals)}
          </View>)}

        {mix && mix.featured.length > 0 && (
          <Section title="Featured" action={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.goldSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill }}>
            <Ionicons name="star" size={12} color="#B97A00" /><Text style={{ color: colors.goldText, fontSize: 12, fontWeight: '700' }}>Top picks</Text></View>}>
            {row(mix.featured)}</Section>)}

        {mix && mix.fresh.length > 0 && <Section title="New arrivals" action={<View style={{ backgroundColor: colors.tealSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill }}>
          <Text style={{ color: colors.tealText, fontSize: 12, fontWeight: '700' }}>Just in</Text></View>}>{row(mix.fresh)}</Section>}

        {mix && mix.topRated.length > 0 && <Section title="Top rated by shoppers">{row(mix.topRated)}</Section>}
        {mix && mix.budget.length > 0 && <Section title="Under GH₵100">{row(mix.budget)}</Section>}
        {mix && mix.categories.map((c) => <Section key={c.id} title={`Popular in ${c.name}`}>{row(c.items)}</Section>)}

        {moreItems.length > 0 && (
          <Section title="More to explore">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 }}>
              {exploreList(moreItems, mix?.shownIds ?? new Set()).map((p) => <ProductCard key={p.id} p={p} width={cellW - 8} />)}
            </View>
            {moreBusy && <ActivityIndicator color={colors.primary} style={{ margin: 16 }} />}
          </Section>)}
        </>)}

        {/* Trust strip */}
        <View style={{ flexDirection: 'row', margin: 12, marginTop: 20, backgroundColor: colors.tealSoft, borderRadius: radius.lg, padding: 14, justifyContent: 'space-around' }}>
          {[['shield-checkmark-outline', 'Secure pay'], ['bicycle-outline', 'Fast delivery'], ['refresh-outline', '7-day returns']].map(([icon, label]) => (
            <View key={label} style={{ alignItems: 'center', gap: 4 }}><Ionicons name={icon as any} size={22} color={colors.teal} />
              <Text style={{ color: colors.tealText, fontWeight: '700', fontSize: 12 }}>{label}</Text></View>))}
        </View>
        <View style={{ height: 24 }} />
      </ScrollView>
      <AssistantFab />
    </SafeAreaView>
  );
}
