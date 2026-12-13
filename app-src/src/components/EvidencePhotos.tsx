// Shows the private evidence photos of a return (signed links that expire after an hour). Tap a photo to see it larger.
import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { Text } from './Text';
import { supabase } from '../lib/supabase';
import { colors, radius } from '../lib/theme';

export function EvidencePhotos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<string[]>([]); const [big, setBig] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const out: string[] = [];
      for (const p of paths ?? []) { const { data } = await supabase.storage.from('return-evidence').createSignedUrl(p, 3600); if (data?.signedUrl) out.push(data.signedUrl); }
      if (alive) setUrls(out);
    })();
    return () => { alive = false; };
  }, [(paths ?? []).join('|')]);
  if (!paths?.length) return <Text style={{ color: colors.muted, marginTop: 6 }}>No photo attached.</Text>;
  return (
    <View style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {urls.map((u, i) => (
          <Pressable key={u} onPress={() => setBig(u)}>
            <Image source={{ uri: u }} style={{ width: i === 0 ? 150 : 70, height: i === 0 ? 110 : 70, borderRadius: radius.sm, backgroundColor: colors.sand }} />
            {i === 0 && <Text style={{ fontSize: 11, color: colors.muted }}>Rider holding the item</Text>}
          </Pressable>))}
      </View>
      <Modal visible={!!big} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <Pressable onPress={() => setBig(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center' }}>
          {big && <Image source={{ uri: big }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}</Pressable>
      </Modal>
    </View>
  );
}
