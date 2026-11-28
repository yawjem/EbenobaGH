// Ebenoba-styled messages, instead of the grey system pop-ups.
//
//   import { Alert } from '../src/components/Dialog';
//   Alert.alert('Saved', 'Your profile is updated.');                  -> a small toast that slides in and fades out
//   Alert.alert('Sign out?', '', [{ text: 'Cancel' }, { text: 'Sign out', style: 'destructive', onPress }]);   -> a themed dialog
//
// It has the same shape as React Native's Alert.alert, so any screen can switch just by changing its import.
// Rule: no buttons -> toast (does not block the screen). Buttons -> dialog (the person must choose).
// <DialogHost /> is mounted once in app/_layout.tsx; without it, this falls back to the system alert.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert as SystemAlert, Animated, Easing, Modal, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { colors, radius } from '../lib/theme';

export type DialogButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type Kind = 'success' | 'error' | 'warn' | 'info';
type Spec = { id: number; title: string; message?: string; buttons: DialogButton[]; kind: Kind };

let host: { dialog: (s: Spec) => void; toast: (s: Spec) => void } | null = null;
let seq = 0;

const look: Record<Kind, { bg: string; fg: string; bar: string; icon: any }> = {
  success: { bg: colors.successSoft, fg: colors.greenText, bar: colors.success, icon: 'checkmark-circle' },
  error:   { bg: colors.blush,       fg: colors.deep,      bar: colors.primary, icon: 'alert-circle' },
  warn:    { bg: colors.goldSoft,    fg: colors.goldText,  bar: colors.gold,    icon: 'information-circle' },
  info:    { bg: colors.navySoft,    fg: colors.navy,      bar: colors.navy,    icon: 'chatbubble-ellipses' },
};

// Picks the icon and colour from the wording, so the many existing messages need no changes.
function guess(title: string, message?: string): Kind {
  const t = `${title} ${message ?? ''}`.toLowerCase();
  if (/could not|couldn't|failed|error|not ready|not found|wrong|denied|invalid|unable|went wrong/.test(t)) return 'error';
  if (/saved|added|done|sent|success|approved|updated|welcome|linked|verified|confirmed/.test(t)) return 'success';
  if (/check|missing|needed|required|enter|choose|add at least|add a |must|pick|longer|include|two pictures|up to/.test(t)) return 'warn';
  return 'info';
}

export const Alert = {
  alert(title: string, message?: string, buttons?: DialogButton[], kind?: Kind) {
    const msg = message && message.trim() ? message : undefined;
    if (!host) { SystemAlert.alert(title, msg, buttons as any); return; }
    const spec: Spec = { id: ++seq, title, message: msg, buttons: buttons ?? [], kind: kind ?? guess(title, msg) };
    if (spec.buttons.length) host.dialog(spec); else host.toast(spec);
  },
};

/** A small message that never blocks the screen. */
export const toast = (title: string, message?: string, kind?: Kind) => Alert.alert(title, message, undefined, kind);

/** Asks a yes/no question in the app's style. Resolves true when the person confirms. */
export const confirm = (title: string, message: string, confirmText = 'Yes', destructive = false) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });

export function DialogHost() {
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<Spec[]>([]);
  const [t, setT] = useState<Spec | null>(null);
  const slide = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideToast = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(slide, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => setT(null));
  }, [slide]);

  useEffect(() => {
    host = {
      dialog: (s) => setQueue((q) => [...q, s]),
      toast: (s) => {
        if (timer.current) clearTimeout(timer.current);
        setT(s); slide.setValue(0);
        Animated.timing(slide, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        timer.current = setTimeout(hideToast, s.kind === 'error' || s.message ? 5000 : 3200);
      },
    };
    return () => { host = null; if (timer.current) clearTimeout(timer.current); };
  }, [hideToast, slide]);

  const current = queue[0];
  const close = (b?: DialogButton) => { setQueue((q) => q.slice(1)); if (b?.onPress) setTimeout(b.onPress, 0); };
  const cancelBtn = current?.buttons.find((b) => b.style === 'cancel');

  const lastDefault = current ? current.buttons.map((b) => b.style ?? 'default').lastIndexOf('default') : -1;

  return (
    <>
      <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => close(cancelBtn)} statusBarTranslucent>
        {current && (
          <View style={{ flex: 1, backgroundColor: 'rgba(31,26,27,0.55)', justifyContent: 'center', padding: 28 }}>
            <View style={{ backgroundColor: '#fff', borderRadius: radius.lg + 4, padding: 22, width: '100%', maxWidth: 380, alignSelf: 'center', alignItems: 'center' }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: look[current.kind].bg, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={look[current.kind].icon} size={30} color={look[current.kind].fg} />
              </View>
              <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center', marginTop: 14 }}>{current.title}</Text>
              {!!current.message && <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 21 }}>{current.message}</Text>}
              <View style={{ flexDirection: current.buttons.length > 2 ? 'column' : 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' }}>
                {current.buttons.map((b, i) => {
                  const st = b.style ?? 'default';
                  const solid = st === 'destructive' || (st === 'default' && i === lastDefault);
                  return (
                    <Pressable key={i} onPress={() => close(b)}
                      style={({ pressed }) => ({ flex: current.buttons.length > 2 ? undefined : 1, paddingVertical: 13, borderRadius: radius.md, alignItems: 'center',
                        backgroundColor: solid ? (pressed ? colors.deep : colors.primary) : st === 'cancel' ? '#fff' : colors.blush,
                        borderWidth: st === 'cancel' ? 1.5 : 0, borderColor: colors.border })}>
                      <Text style={{ fontWeight: '700', color: solid ? '#fff' : st === 'cancel' ? colors.muted : colors.primary }}>{b.text ?? 'OK'}</Text>
                    </Pressable>);
                })}
              </View>
            </View>
          </View>)}
      </Modal>

      {t && (
        <Animated.View pointerEvents="box-none"
          style={{ position: 'absolute', left: 12, right: 12, top: insets.top + 8, zIndex: 9999, elevation: 12, opacity: slide,
            transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
          <Pressable onPress={hideToast}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: radius.md, padding: 14, maxWidth: 520, alignSelf: 'center', width: '100%',
              borderLeftWidth: 5, borderLeftColor: look[t.kind].bar, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
            <Ionicons name={look[t.kind].icon} size={26} color={look[t.kind].bar} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{t.title}</Text>
              {!!t.message && <Text style={{ color: colors.muted, marginTop: 2, fontSize: 13, lineHeight: 18 }}>{t.message}</Text>}
            </View>
          </Pressable>
        </Animated.View>)}
    </>
  );
}
