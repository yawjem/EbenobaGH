// "Sign-in methods" card on the Account screen. One person, one account, any way in:
// email + password, phone code, Google. Adding a method never creates a second account.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { useAuth } from '../state/auth';
import { colors, radius } from '../lib/theme';
import { toE164Gh, toLocalGh } from '../lib/phone';
import { linkGoogle } from '../lib/oauth';
import { Text, TextInput } from './Text';
import { Alert, confirm } from './Dialog';
import { Button } from './ui';

type Panel = null | 'email' | 'phone';

const friendly = (m: string) =>
  /rate limit|too many|security purposes/i.test(m) ? 'Too many tries. Please wait a minute and try again.'
  : /expired|invalid|incorrect/i.test(m) ? 'That code is wrong or has expired. Check it, or ask for a new one.'
  : /already (been )?registered|already exists|already in use|duplicate|taken/i.test(m) ? 'That is already used by another account. Sign in to that account instead, or use a different one.'
  : /manual linking|linking is disabled/i.test(m) ? 'Linking Google is switched off on the server. Ask the admin to turn on “Allow manual linking”.'
  : /sms|twilio|provider|sender/i.test(m) ? 'The SMS could not be sent right now. Please try again a bit later.'
  : m;

export function LinkedAccounts() {
  const { session, refreshProfile } = useAuth();
  const [providers, setProviders] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>(null);
  const [step, setStep] = useState<'enter' | 'code'>('enter');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');

  const user = session?.user;
  const load = useCallback(async () => {
    const { data } = await supabase.auth.getUserIdentities();
    setProviders((data?.identities ?? []).map((i) => i.provider));
  }, []);
  useEffect(() => { if (user) load(); }, [user?.id, load]);
  if (!user) return null;

  const hasEmail = providers.includes('email');
  const hasPhone = providers.includes('phone') || !!user.phone;
  const hasGoogle = providers.includes('google');
  const count = [hasEmail, hasPhone, hasGoogle].filter(Boolean).length;

  const open = (p: Panel) => {
    setPanel(p); setStep('enter'); setCode(''); setPassword('');
    setEmail(p === 'email' ? (user.email ?? '') : email);
  };
  const done = async (title: string, msg: string) => {
    await supabase.auth.refreshSession();
    await refreshProfile(); await load();
    setPanel(null); setStep('enter'); setCode(''); setPassword('');
    Alert.alert(title, msg, undefined, 'success');
  };

  // ---- email + password
  const sendEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return Alert.alert('Check your email address');
    if (password.length < 6) return Alert.alert('Choose a longer password', 'At least 6 characters. You will use it to sign in with your email.');
    setBusy(true);
    const same = e === (user.email ?? '').toLowerCase();
    const { error } = await supabase.auth.updateUser(same ? { password } : { email: e, password });
    setBusy(false);
    if (error) return Alert.alert('Could not add email sign-in', friendly(error.message));
    if (same) return done('Email sign-in added', 'You can now sign in with your email and password too.');
    setStep('code');
    Alert.alert('Check your inbox', `A 6-digit code was sent to ${e}.`, undefined, 'success');
  };
  const verifyEmail = async () => {
    if (!/^\d{6}$/.test(code)) return Alert.alert('Enter your code', 'Type the 6-digit code sent to your email.');
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email_change' });
    setBusy(false);
    if (error) return Alert.alert('Could not verify', friendly(error.message));
    done('Email sign-in added', 'You can now sign in with your email and password too.');
  };

  // ---- phone
  const sendPhone = async () => {
    const e164 = toE164Gh(phone);
    if (!e164) return Alert.alert('Check your number', 'Enter a Ghana mobile number, e.g. 024 412 3456.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ phone: e164 });
    setBusy(false);
    if (error) return Alert.alert('Could not send the code', friendly(error.message));
    setStep('code');
    Alert.alert('Check your phone', 'A 6-digit code was sent by SMS.', undefined, 'success');
  };
  const verifyPhone = async () => {
    if (!/^\d{6}$/.test(code)) return Alert.alert('Enter your code', 'Type the 6-digit code sent by SMS.');
    const e164 = toE164Gh(phone)!;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: e164, token: code, type: 'phone_change' });
    setBusy(false);
    if (error) return Alert.alert('Could not verify', friendly(error.message));
    done('Phone number added', 'You can now sign in with a code sent to this number.');
  };

  // ---- google
  const addGoogle = async () => {
    setBusy(true);
    const r = await linkGoogle();
    setBusy(false);
    if (r.ok) return done('Google linked', 'You can now sign in with Google too.');
    if (!r.cancelled) Alert.alert('Could not link Google', friendly(r.error ?? 'Please try again.'));
  };
  const removeGoogle = async () => {
    if (count < 2) return Alert.alert('Keep at least one way to sign in', 'Add another sign-in method first, then you can remove this one.');
    if (!(await confirm('Remove Google sign-in?', 'You can still sign in with your other methods.', 'Remove', true))) return;
    const { data } = await supabase.auth.getUserIdentities();
    const g = data?.identities.find((i) => i.provider === 'google');
    if (!g) return;
    const { error } = await supabase.auth.unlinkIdentity(g);
    if (error) return Alert.alert('Could not remove Google', friendly(error.message));
    await supabase.auth.refreshSession(); await load();
    Alert.alert('Google removed', 'It is no longer linked to this account.', undefined, 'success');
  };

  const Row = ({ icon, title, detail, linked, action, onAction, onRemove }:
    { icon: any; title: string; detail: string; linked: boolean; action: string; onAction: () => void; onRemove?: () => void }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: linked ? colors.successSoft : colors.surface }}>
        <Ionicons name={icon} size={20} color={linked ? colors.success : colors.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', color: colors.text }}>{title}</Text>
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 1 }} numberOfLines={1}>{detail}</Text>
      </View>
      {linked
        ? onRemove
          ? <Pressable onPress={onRemove} hitSlop={8}><Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>Remove</Text></Pressable>
          : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="checkmark-circle" size={18} color={colors.success} /><Text style={{ color: colors.greenText, fontWeight: '600', fontSize: 13 }}>Linked</Text></View>
        : <Pressable onPress={onAction} disabled={busy} style={{ backgroundColor: colors.blush, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill }}>
            <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>{action}</Text></Pressable>}
    </View>
  );

  const input = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors.bg, marginTop: 10 } as const;

  return (
    <View style={{ margin: 16, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.bg }}>
      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>Ways to sign in</Text>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>Add more than one, so you can always get back into this account.</Text>

      <Row icon="mail-outline" title="Email and password" detail={hasEmail ? (user.email ?? '') : 'Not added yet'} linked={hasEmail} action="Add" onAction={() => open('email')} />
      <Row icon="call-outline" title="Phone number" detail={hasPhone ? toLocalGh(user.phone) : 'Not added yet'} linked={hasPhone} action="Add" onAction={() => open('phone')} />
      <Row icon="logo-google" title="Google" detail={hasGoogle ? 'Sign in with one tap' : 'Not linked yet'} linked={hasGoogle} action="Link" onAction={addGoogle} onRemove={removeGoogle} />

      {panel === 'email' && (
        <View style={{ marginTop: 6, padding: 14, backgroundColor: colors.surface, borderRadius: radius.md }}>
          {step === 'enter' ? (<>
            <Text style={{ fontWeight: '600' }}>Add email sign-in</Text>
            <TextInput value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" keyboardType="email-address" style={input} placeholderTextColor={colors.muted} />
            <TextInput value={password} onChangeText={setPassword} placeholder="Choose a password (6+ characters)" secureTextEntry style={input} placeholderTextColor={colors.muted} />
            <Button title="Continue" onPress={sendEmail} loading={busy} style={{ marginTop: 12 }} />
          </>) : (<>
            <Text style={{ fontWeight: '600' }}>Enter the code sent to your email</Text>
            <TextInput value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={6} style={input} placeholderTextColor={colors.muted} />
            <Button title="Confirm" onPress={verifyEmail} loading={busy} style={{ marginTop: 12 }} />
            <Pressable onPress={sendEmail} style={{ alignSelf: 'center', marginTop: 12 }}><Text style={{ color: colors.primary, fontWeight: '600' }}>Send a new code</Text></Pressable>
          </>)}
          <Pressable onPress={() => setPanel(null)} style={{ alignSelf: 'center', marginTop: 10 }}><Text style={{ color: colors.muted }}>Cancel</Text></Pressable>
        </View>)}

      {panel === 'phone' && (
        <View style={{ marginTop: 6, padding: 14, backgroundColor: colors.surface, borderRadius: radius.md }}>
          {step === 'enter' ? (<>
            <Text style={{ fontWeight: '600' }}>Add your phone number</Text>
            <TextInput value={phone} onChangeText={setPhone} placeholder="024 412 3456" keyboardType="phone-pad" style={input} placeholderTextColor={colors.muted} />
            <Button title="Send code" onPress={sendPhone} loading={busy} style={{ marginTop: 12 }} />
          </>) : (<>
            <Text style={{ fontWeight: '600' }}>Enter the code sent by SMS</Text>
            <TextInput value={code} onChangeText={setCode} placeholder="6-digit code" keyboardType="number-pad" maxLength={6} style={input} placeholderTextColor={colors.muted} />
            <Button title="Confirm" onPress={verifyPhone} loading={busy} style={{ marginTop: 12 }} />
            <Pressable onPress={sendPhone} style={{ alignSelf: 'center', marginTop: 12 }}><Text style={{ color: colors.primary, fontWeight: '600' }}>Send a new code</Text></Pressable>
          </>)}
          <Pressable onPress={() => setPanel(null)} style={{ alignSelf: 'center', marginTop: 10 }}><Text style={{ color: colors.muted }}>Cancel</Text></Pressable>
        </View>)}
    </View>
  );
}
