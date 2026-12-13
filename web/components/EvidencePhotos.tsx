'use client';
// Private return photos, shown through signed links that expire after an hour. Click a photo to open it full size.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export function EvidencePhotos({ paths }: { paths: string[] | null }) {
  const [urls, setUrls] = useState<string[]>([]); const [big, setBig] = useState<string | null>(null);
  const key = (paths ?? []).join('|');
  useEffect(() => {
    let alive = true;
    (async () => {
      const out: string[] = [];
      for (const p of paths ?? []) { const { data } = await supabase.storage.from('return-evidence').createSignedUrl(p, 3600); if (data?.signedUrl) out.push(data.signedUrl); }
      if (alive) setUrls(out);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!paths?.length) return <p className="muted small">No photo attached.</p>;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', margin: '8px 0' }}>
      {urls.map((u, i) => (
        <div key={u}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt={i === 0 ? 'Rider holding the damaged item' : 'Extra photo of the damage'} onClick={() => setBig(u)}
            style={{ width: i === 0 ? 180 : 84, height: i === 0 ? 135 : 84, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', border: '1px solid #ddd' }} />
          {i === 0 && <div className="muted small">Rider holding the item</div>}
        </div>))}
      {big && (
        <div onClick={() => setBig(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.88)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={big} alt="Evidence photo" style={{ maxWidth: '95%', maxHeight: '92%' }} /></div>)}
    </div>
  );
}
