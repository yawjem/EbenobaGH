// "Shopping assistant" controls: pause its conversation starters for a while, or switch them off completely.
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { useAuth } from '../state/auth';
import { setAssistantPrefs } from '../lib/assistant';
import { colors, radius } from '../lib/theme';

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });

export function AssistantSettings() {
  const { profile, refreshProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const p: any = profile ?? {};
  const off = p.assistant_mode === 'off';
  const snoozed = !off && p.assistant_snooze_until && new Date(p.assistant_snooze_until) > new Date();
  const set = async (mode: 'on' | 'off', hours?: number) => { setBusy(true); await setAssistantPrefs(mode, hours); await refreshProfile(); setBusy(false); };
  const chip = (label: string, active: boolean, onPress: () => void) => (
    <Pressable key={label} disabled={busy} onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1.5,
      borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.blush : '#fff', opacity: busy ? 0.6 : 1 }}>
      <Text style={{ fontWeight: '700', fontSize: 13, color: active ? colors.primary : colors.text }}>{label}</Text></Pressable>);
  return (
    <View style={{ padding: 16, borderBottomWidth: 1, borderColor: colors.border }}>
      <Text style={{ fontWeight: '600' }}>Shopping assistant messages</Text>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
        {off ? 'Off. The assistant will not start conversations. It can still be opened from the Home screen when needed.'
          : snoozed ? `Paused until ${when(p.assistant_snooze_until)}.`
          : 'The assistant may occasionally start a chat with a question or a price you may like.'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {chip('On', !off && !snoozed, () => set('on'))}
        {chip('Pause 1 day', false, () => set('on', 24))}
        {chip('Pause 1 week', false, () => set('on', 24 * 7))}
        {chip('Off', off, () => set('off'))}
      </View>
    </View>
  );
}
