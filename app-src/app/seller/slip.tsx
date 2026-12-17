// Packing slip: read-only. The seller can view, print and save it as a PDF, or flag a wrong detail to Ebenoba GH.
import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Text, TextInput } from '../../src/components/Text';
import { Alert } from '../../src/components/Dialog';
import { Button } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { colors, radius } from '../../src/lib/theme';
import { column } from '../../src/lib/responsive';
import { Slip, scanUrl, slipAddressLines, slipDate, slipEta, slipHtml } from '../../src/lib/slip';
import { qrMatrix } from '../../src/lib/qr';

function Qr({ text, size = 96 }: { text: string; size?: number }) {
  const m = React.useMemo(() => qrMatrix(text), [text]); const n = m.length; const u = size / n;
  return (
    <View style={{ width: size, height: size, backgroundColor: '#fff' }}>
      {m.map((row, r) => { const runs: [number, number][] = []; let c = 0;
        while (c < n) { if (row[c]) { let e = c; while (e < n && row[e]) e++; runs.push([c, e - c]); c = e; } else c++; }
        return runs.map(([x, w]) => <View key={`${r}-${x}`} style={{ position: 'absolute', left: x * u, top: r * u, width: w * u + 0.4, height: u + 0.4, backgroundColor: '#000' }} />); })}
    </View>);
}
const L = ({ t }: { t: string }) => <Text style={{ fontSize: 11, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1, marginTop: 12 }}>{t}</Text>;

export default function SlipScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const router = useRouter();
  const [s, setS] = useState<Slip | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flagging, setFlagging] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const load = async () => {
    const { data, error } = await supabase.rpc('packing_slip', { p_package: id });
    if (error) setErr(error.message); else setS(data as Slip);
  };
  useEffect(() => { load(); }, [id]);

  const print = async () => {
    if (!s) return; setBusy('print');
    try { await Print.printAsync({ html: slipHtml(s) }); } catch (e: any) { if (!/cancel/i.test(String(e?.message))) Alert.alert('Could not print', e?.message ?? 'Try "Save as PDF" instead.'); }
    setBusy(null);
  };
  const savePdf = async () => {
    if (!s) return; setBusy('pdf');
    try {
      const { uri } = await Print.printToFileAsync({ html: slipHtml(s) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Packing slip ${s.order_number}`, UTI: 'com.adobe.pdf' });
      else Alert.alert('Saved', 'The PDF was created but this phone cannot share files.');
    } catch (e: any) { Alert.alert('Could not create the PDF', e?.message ?? ''); }
    setBusy(null);
  };
  const sendFlag = async () => {
    setBusy('flag');
    const { error } = await supabase.rpc('flag_packing_slip', { p_package: id, p_reason: reason });
    setBusy(null);
    if (error) return Alert.alert('Could not send', error.message);
    setFlagging(false); setReason(''); setSent(true); load();
  };

  if (err && !s) return <View style={{ flex: 1, padding: 24, backgroundColor: colors.bg }}><Text style={{ fontWeight: '800', fontSize: 18 }}>Packing slip not available</Text><Text style={{ color: colors.muted, marginTop: 6 }}>{err}</Text><Button title="Back to orders" onPress={() => router.back()} style={{ marginTop: 16 }} /></View>;
  if (!s) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  const d = s.deliver_to; const eta = slipEta(s.delivery);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ ...column, padding: 14, paddingBottom: 30 }}>
        {fresh === '1' && <View style={{ backgroundColor: '#E6F6EE', borderRadius: radius.md, padding: 12, marginBottom: 10 }}><Text style={{ color: colors.greenText, fontWeight: '700' }}>Marked as packed. Print this slip and tape it to the package.</Text></View>}
        {sent && <View style={{ backgroundColor: '#E6F6EE', borderRadius: radius.md, padding: 12, marginBottom: 10 }}><Text style={{ color: colors.greenText, fontWeight: '700' }}>Thank you. Ebenoba GH has been told and will check the order details.</Text></View>}
        {s.open_flag && !sent && <View style={{ backgroundColor: '#FFF4D6', borderRadius: radius.md, padding: 12, marginBottom: 10 }}><Text style={{ color: '#7A5200' }}>A problem with this slip was reported and is waiting for review.</Text></View>}

        <View style={{ backgroundColor: '#fff', borderWidth: 2, borderColor: '#111', borderRadius: 8, padding: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800', letterSpacing: 1.5, fontSize: 12 }}>PACKING SLIP</Text>
            <Text style={{ fontWeight: '700', fontSize: 12 }}>Package {s.package_index} of {s.package_count}</Text>
          </View>
          <L t="Order number" />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <Text style={{ flex: 1, fontSize: 32, fontWeight: '900', color: '#111', lineHeight: 38 }} adjustsFontSizeToFit numberOfLines={3}>{s.order_number}</Text>
            <View style={{ alignItems: 'center' }}><Qr text={scanUrl(s.package_id)} /><Text style={{ fontSize: 9, color: colors.muted, marginTop: 2 }}>Scan to open order</Text></View>
          </View>
          <View style={{ borderBottomWidth: 2, borderStyle: 'dashed', borderColor: '#111', marginTop: 10 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}><L t="Fulfilled by" /><Text style={{ fontSize: 19, fontWeight: '800' }}>{s.fulfilled_by}</Text>
              {(s.shop_city || s.shop_phone) ? <Text style={{ color: colors.muted, fontSize: 12 }}>{[s.shop_city, s.shop_phone].filter(Boolean).join(' · ')}</Text> : null}</View>
            <View style={{ alignItems: 'flex-end' }}><L t="Order date" /><Text style={{ fontSize: 16, fontWeight: '800' }}>{slipDate(s.placed_at)}</Text></View>
          </View>
          <View style={{ borderWidth: 1.5, borderColor: '#111', borderRadius: 8, padding: 12, marginTop: 14 }}>
            <Text style={{ fontSize: 11, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Deliver to</Text>
            <Text style={{ fontSize: 19, fontWeight: '800' }}>{d.recipient_name}</Text>
            {d.phone ? <Text style={{ fontSize: 19, fontWeight: '800' }}>{d.phone}</Text> : null}
            {slipAddressLines(d).map((l, i) => <Text key={i} style={{ fontSize: 15, marginTop: 2 }}>{l}</Text>)}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}><L t="Delivery" /><Text>{[s.delivery.method, s.delivery.speed].filter(Boolean).join(' · ')}{s.delivery.courier_name ? ` · ${s.delivery.courier_name}` : ''}</Text></View>
            {eta ? <View style={{ alignItems: 'flex-end' }}><L t="Expected" /><Text>{eta}</Text></View> : null}
          </View>
          <View style={{ marginTop: 16, borderTopWidth: 2, borderColor: '#111' }}>
            {s.items.map((it, i) => (
              <View key={i} style={{ flexDirection: 'row', paddingVertical: 9, borderBottomWidth: 1, borderColor: '#bbb', gap: 8 }}>
                <Text style={{ fontSize: 16 }}>☐</Text>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '800' }}>{it.title}</Text>{it.variant ? <Text style={{ color: colors.muted, fontSize: 12 }}>{it.variant}</Text> : null}{it.sku ? <Text style={{ color: colors.muted, fontSize: 12 }}>SKU {it.sku}</Text> : null}</View>
                <Text style={{ fontWeight: '900', fontSize: 16 }}>× {it.qty}</Text>
              </View>))}
          </View>
          <Text style={{ textAlign: 'right', fontWeight: '800', marginTop: 8 }}>Total items: {s.item_count}</Text>
          <Text style={{ textAlign: 'center', fontSize: 11, color: colors.muted, marginTop: 12 }}>Ebenoba GH · shopebenoba.com · Handle with care. Do not open until delivered.</Text>
        </View>

        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 12 }}>This slip cannot be edited. If a detail is wrong, report it so Ebenoba GH can check the order.</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Button title="Print slip" loading={busy === 'print'} onPress={print} style={{ flex: 1 }} />
          <Button title="Save as PDF" variant="soft" loading={busy === 'pdf'} onPress={savePdf} style={{ flex: 1 }} />
        </View>
        <Button title="Something on this slip is wrong" variant="outline" disabled={s.open_flag} onPress={() => setFlagging(true)} style={{ marginTop: 10 }} />
      </ScrollView>

      <Modal visible={flagging} transparent animationType="fade" onRequestClose={() => setFlagging(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: radius.lg, padding: 18 }}>
            <Text style={{ fontWeight: '800', fontSize: 16, color: colors.navy }}>Report a problem with this slip</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>The slip cannot be changed. Say what is wrong, for example a wrong phone number, quantity or item.</Text>
            <TextInput value={reason} onChangeText={setReason} multiline placeholder="What is inaccurate?" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, marginTop: 10, minHeight: 80, textAlignVertical: 'top' }} />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Button title="Cancel" variant="soft" onPress={() => setFlagging(false)} style={{ flex: 1 }} />
              <Button title="Send" loading={busy === 'flag'} disabled={reason.trim().length < 3} onPress={sendFlag} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
