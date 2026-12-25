import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { colors } from '../lib/theme';

// Opening screen. It starts on the very same picture as the phone's own splash (white, centred logo), so there is no jump,
// then the logo settles in, a thin crimson bar fills, and the whole thing fades away to reveal the app.
export function AnimatedSplash({ ready }: { ready: boolean }) {
  const [gone, setGone] = useState(false);
  const logo = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const minDone = useRef(false);
  const [min, setMin] = useState(false);

  useEffect(() => {
    Animated.spring(logo, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
    Animated.timing(bar, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    const t = setTimeout(() => { minDone.current = true; setMin(true); }, 1600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (ready && min) Animated.timing(fade, { toValue: 0, duration: 380, useNativeDriver: true }).start(() => setGone(true));
  }, [ready, min]);

  if (gone) return null;
  const scale = logo.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  return (
    <Animated.View pointerEvents="auto" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', zIndex: 999, opacity: fade }]}>
      <Animated.View style={{ transform: [{ scale }], opacity: logo.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }}>
        <Image source={require('../../assets/splash.png')} style={{ width: 260, height: 260 }} resizeMode="contain" />
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 90, width: 120, height: 4, borderRadius: 2, backgroundColor: colors.blush, overflow: 'hidden' }}>
        <Animated.View style={{ height: 4, backgroundColor: colors.primary, width: bar.interpolate({ inputRange: [0, 1], outputRange: [0, 120] }) }} />
      </View>
    </Animated.View>
  );
}
