// Grey placeholder shapes that pulse softly while data loads, so nobody stares at a blank screen.
// All skeletons share ONE animation, so they pulse in step and cost almost nothing.
import React, { useEffect } from 'react';
import { Animated, View, ViewStyle } from 'react-native';
import { colors, radius } from '../lib/theme';

const pulse = new Animated.Value(0.55);
let users = 0;
let loop: Animated.CompositeAnimation | null = null;

function useShared() {
  useEffect(() => {
    if (users++ === 0) {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 800, useNativeDriver: true }),
      ]));
      loop.start();
    }
    return () => { if (--users === 0) { loop?.stop(); loop = null; } };
  }, []);
}

export function Skeleton({ w = '100%', h = 14, r = radius.sm, style }: { w?: number | string; h?: number; r?: number; style?: ViewStyle }) {
  useShared();
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ width: w as any, height: h, borderRadius: r, backgroundColor: '#E9E2E3', opacity: pulse }, style]} />;
}

// Same size and spacing as a real product tile, so nothing jumps when the products arrive.
export function ProductCardSkeleton({ width }: { width?: number }) {
  return (
    <View style={[{ backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 8, margin: 4 }, width ? { width } : { flex: 1 }]}>
      <Skeleton h={undefined as any} style={{ aspectRatio: 1, height: undefined }} />
      <Skeleton h={12} style={{ marginTop: 10 }} />
      <Skeleton h={12} w="70%" style={{ marginTop: 6 }} />
      <Skeleton h={16} w="45%" style={{ marginTop: 10 }} />
    </View>
  );
}

export function ProductGridSkeleton({ cols, rows = 3 }: { cols: number; rows?: number }) {
  return (
    <View style={{ paddingHorizontal: 8 }}>
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {Array.from({ length: cols }).map((__, c) => <ProductCardSkeleton key={c} />)}
        </View>))}
    </View>
  );
}

export function ProductRowSkeleton({ card, count = 4 }: { card: number; count?: number }) {
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 8, overflow: 'hidden' }}>
      {Array.from({ length: count }).map((_, i) => <ProductCardSkeleton key={i} width={card} />)}
    </View>
  );
}

// Cart lines, order cards, seller lists: a picture on the left and two or three lines of text.
export function ListRowSkeleton({ count = 4, image = true }: { count?: number; image?: boolean }) {
  return (
    <View style={{ padding: 12 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: 10, backgroundColor: colors.bg }}>
          {image && <Skeleton w={72} h={72} r={radius.sm} />}
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <Skeleton h={13} w="80%" />
            <Skeleton h={12} w="50%" style={{ marginTop: 8 }} />
            <Skeleton h={14} w="35%" style={{ marginTop: 10 }} />
          </View>
        </View>))}
    </View>
  );
}

export function ProductPageSkeleton({ size }: { size: number }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ width: size, alignSelf: 'center' }}><Skeleton h={size} r={0} /></View>
      <View style={{ padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        <Skeleton h={20} w="85%" />
        <Skeleton h={20} w="55%" style={{ marginTop: 8 }} />
        <Skeleton h={26} w="40%" style={{ marginTop: 16 }} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}>
          {[0, 1, 2].map((i) => <Skeleton key={i} w={70} h={38} r={radius.pill} />)}
        </View>
        <Skeleton h={48} r={radius.md} style={{ marginTop: 22 }} />
        <Skeleton h={12} style={{ marginTop: 22 }} /><Skeleton h={12} w="92%" style={{ marginTop: 8 }} /><Skeleton h={12} w="70%" style={{ marginTop: 8 }} />
      </View>
    </View>
  );
}

export function OrderSkeleton() {
  return (
    <View style={{ padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
      <Skeleton h={24} w="50%" /><Skeleton h={12} w="70%" style={{ marginTop: 10 }} />
      {[0, 1].map((i) => (
        <View key={i} style={{ marginTop: 18, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md }}>
          <Skeleton h={14} w="40%" /><Skeleton h={12} w="60%" style={{ marginTop: 10 }} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}><Skeleton w={56} h={56} /><View style={{ flex: 1 }}><Skeleton h={12} /><Skeleton h={12} w="50%" style={{ marginTop: 8 }} /></View></View>
        </View>))}
    </View>
  );
}

export function StatsSkeleton() {
  return (
    <View style={{ padding: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[0, 1].map((i) => <View key={i} style={{ flex: 1, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md }}><Skeleton h={12} w="50%" /><Skeleton h={22} w="70%" style={{ marginTop: 10 }} /></View>)}
      </View>
      <Skeleton h={140} r={radius.md} style={{ marginTop: 14 }} />
      <Skeleton h={14} w="40%" style={{ marginTop: 18 }} /><Skeleton h={12} style={{ marginTop: 10 }} /><Skeleton h={12} w="80%" style={{ marginTop: 8 }} />
    </View>
  );
}
