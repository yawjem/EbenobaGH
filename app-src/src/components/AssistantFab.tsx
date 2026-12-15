// Floating crimson assistant button with two gold eyes that glow in changing patterns.
// Drag it anywhere; on release it slides to the nearest left or right edge. Tap opens the chat. The spot is remembered.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, PanResponder, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '../lib/theme';

const SIZE = 64, MARGIN = 10, KEY = 'eb_assistant_fab';
const GOLD = '#FFC93C';
type Pos = { side: 'left' | 'right'; y: number };

export function AssistantFab() {
  const [focused, setFocused] = useState(true);   // the eyes only animate while this screen is the one being looked at
  useFocusEffect(React.useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [box, setBox] = useState({ w: 0, h: 0 });
  const pos = useRef(new Animated.ValueXY({ x: -200, y: -200 })).current;   // off-screen until placed
  const cur = useRef({ x: 0, y: 0 }); const saved = useRef<Pos>({ side: 'right', y: -1 });
  const placed = useRef(false); const boxRef = useRef(box); boxRef.current = box;
  const scale = useRef(new Animated.Value(1)).current;
  const eyeL = useRef(new Animated.Value(0.35)).current; const eyeR = useRef(new Animated.Value(0.35)).current;

  useEffect(() => { const id = pos.addListener((v) => { cur.current = v; }); return () => pos.removeListener(id); }, []);
  useEffect(() => { AsyncStorage.getItem(KEY).then((s) => { if (s) { try { const v = JSON.parse(s); if (v?.side) saved.current = v; } catch { /* ignore */ } } }).catch(() => {}); }, []);

  const spot = (p: Pos, b = boxRef.current) => ({ x: p.side === 'left' ? MARGIN : b.w - SIZE - MARGIN, y: Math.min(Math.max(p.y < 0 ? b.h - SIZE - MARGIN - 8 : p.y, MARGIN), b.h - SIZE - MARGIN) });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout; if (!w || !h) return;
    setBox({ w, h }); const t = spot(saved.current, { w, h });
    if (!placed.current) { pos.setValue(t); placed.current = true; } else Animated.spring(pos, { toValue: t, useNativeDriver: false }).start();   // rotation / resize
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { pos.setOffset(cur.current); pos.setValue({ x: 0, y: 0 }); Animated.spring(scale, { toValue: 1.12, useNativeDriver: true }).start(); },
    onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
    onPanResponderRelease: (_, g) => {
      pos.flattenOffset(); Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start();
      if (Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) { router.push('/assistant'); return; }
      const b = boxRef.current; const side: Pos['side'] = cur.current.x + SIZE / 2 < b.w / 2 ? 'left' : 'right';
      const p: Pos = { side, y: Math.min(Math.max(cur.current.y, MARGIN), b.h - SIZE - MARGIN) };
      saved.current = p; AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
      Animated.spring(pos, { toValue: spot(p), useNativeDriver: false, friction: 7 }).start();
    },
    onPanResponderTerminate: () => { pos.flattenOffset(); Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start(); Animated.spring(pos, { toValue: spot(saved.current), useNativeDriver: false }).start(); },
  })).current;

  // Eye patterns, played one after another for ever: both glow, alternate, quick blinks, wink left, wink right, slow breathing.
  useEffect(() => {
    if (!focused) return;
    let stop = false;
    const to = (v: Animated.Value, x: number, ms: number) => Animated.timing(v, { toValue: x, duration: ms, useNativeDriver: true });
    const both = (a: number, b: number, ms: number) => Animated.parallel([to(eyeL, a, ms), to(eyeR, b, ms)]);
    const patterns: (() => Animated.CompositeAnimation)[] = [
      () => Animated.sequence([both(1, 1, 500), both(0.3, 0.3, 500), both(1, 1, 500), both(0.3, 0.3, 500)]),                      // together
      () => Animated.sequence([both(1, 0.2, 350), both(0.2, 1, 350), both(1, 0.2, 350), both(0.2, 1, 350), both(0.35, 0.35, 250)]), // alternate
      () => Animated.sequence([both(1, 1, 120), both(0, 0, 90), both(1, 1, 120), both(0, 0, 90), both(1, 1, 120), both(0.35, 0.35, 700)]), // quick blinks
      () => Animated.sequence([both(1, 1, 300), both(0.05, 1, 200), both(0.05, 1, 500), both(1, 1, 250), both(0.35, 0.35, 600)]),   // wink left
      () => Animated.sequence([both(1, 1, 300), both(1, 0.05, 200), both(1, 0.05, 500), both(1, 1, 250), both(0.35, 0.35, 600)]),   // wink right
      () => Animated.sequence([both(1, 1, 1100), both(0.25, 0.25, 1100), both(1, 1, 1100), both(0.35, 0.35, 600)]),                // slow breathing
    ];
    let i = 0;
    const next = () => { if (stop) return; patterns[i % patterns.length]().start(({ finished }) => { if (finished && !stop) { i++; setTimeout(next, 900 + (i % 3) * 500); } }); };
    next();
    return () => { stop = true; eyeL.stopAnimation(); eyeR.stopAnimation(); };
  }, [focused]);

  const eye = (v: Animated.Value) => (
    <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: GOLD, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.25] }) }] }} />
      <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: GOLD, opacity: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.15, 0.7, 1] }), transform: [{ scaleY: v.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0.2, 1, 1] }) }] }} />
    </View>);

  return (
    <View pointerEvents="box-none" onLayout={onLayout} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {/* The moving layer (position, driven from JS) and the squash layer (scale, native) are separate views: one Animated value cannot use both drivers. */}
      <Animated.View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel="Ask the shopping assistant. Drag to move."
        style={{ position: 'absolute', width: SIZE, height: SIZE, transform: [{ translateX: pos.x }, { translateY: pos.y }] }}>
        <Animated.View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.darkest,
          alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 2, elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 },
          transform: [{ scale }] }}>
          {eye(eyeL)}{eye(eyeR)}
        </Animated.View>
      </Animated.View>
    </View>
  );
}
