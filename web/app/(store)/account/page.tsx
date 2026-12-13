'use client';
import { addressLine, hasPin } from '@/lib/address';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useRequireSignIn } from '@/lib/guard';
import { getConsent, setConsent } from '@/lib/track';
import { toLocalGh } from '@/lib/format';
import { countryName } from '@/lib/countries';

export default function Account() {
  const { session, profile, loading, refreshProfile } = useRequireSignIn();
  const router = useRouter();
  const [name, setName] = useState('');
  const [addresses, setAddresses] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);

  const loadAddr = async () => { const { data } = await supabase.from('addresses').select('*').order('is_default', { ascending: false }); setAddresses(data ?? []); };
  useEffect(() => { if (session) loadAddr(); setTracking(getConsent() === 'yes'); }, [session?.user.id]);
  useEffect(() => { setName(profile?.full_name ?? ''); }, [profile?.id]);

  if (loading || !session || !profile) return <div className="st-skel" style={{ height: 240 }} />;
  const flash = (t: string) => { setMsg(t); setTimeout(() => setMsg(null), 3000); };

  return (
    <div style={{ maxWidth: 760 }}>
      <h1>My account</h1>
      {msg && <div className="st-note ok">{msg}</div>}
      <div className="st-box" style={{ marginTop: 14 }}>
        <h2>Profile</h2>
        <div className="st-form">
          <label className="muted small">Name</label><input value={name} onChange={(e) => setName(e.target.value)} />
          <div className="muted">Email: {profile.email ?? '—'} · Phone: {profile.phone ? toLocalGh(profile.phone) : '—'}</div>
          <div><button className="btn" onClick={async () => { const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', profile.id); if (!error) { await refreshProfile(); flash('Saved.'); } }}>Save</button></div>
        </div>
      </div>

      <div className="st-box" style={{ marginTop: 16 }}>
        <h2>Addresses</h2>
        {addresses.map((a) => (
          <div key={a.id} className="st-line" style={{ alignItems: 'center' }}>
            <div className="st-line-main"><b>{a.recipient_name} · {a.phone}</b>{a.is_default && <span className="badge ok" style={{ marginLeft: 8 }}>Default</span>}
              <div className="muted">{addressLine(a, a.country_code !== 'GH' ? countryName(a.country_code) : null)}</div>{a.address_line2 && <div className="muted small" style={{ fontStyle: 'italic' }}>{a.address_line2}</div>}{a.country_code === 'GH' && <div className="small" style={{ color: hasPin(a) ? '#1a6b5a' : '#b00' }}>{hasPin(a) ? '📍 Pinned on the map' : 'Not pinned. Pin it at checkout.'}</div>}</div>
            {!a.is_default && <button className="btn soft sm" onClick={async () => { await supabase.from('addresses').update({ is_default: false }).eq('user_id', profile.id); await supabase.from('addresses').update({ is_default: true }).eq('id', a.id); loadAddr(); }}>Make default</button>}
            <button className="btn ghost sm" onClick={async () => { if (!confirm('Delete this address?')) return; const { error } = await supabase.from('addresses').delete().eq('id', a.id); if (error) flash('This address is used by an order and cannot be deleted.'); loadAddr(); }}>Delete</button>
          </div>))}
        {!addresses.length && <p className="muted">No saved addresses. You can add one at checkout.</p>}
      </div>

      <div className="st-box" style={{ marginTop: 16 }}>
        <h2>Preferences</h2>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
          <input type="checkbox" checked={profile.promo_push_enabled} onChange={async (e) => { await supabase.from('profiles').update({ promo_push_enabled: e.target.checked }).eq('id', profile.id); refreshProfile(); }} /> Tell me about deals on products I like (app notifications)
        </label>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <input type="checkbox" checked={tracking} onChange={async (e) => { setTracking(e.target.checked); await setConsent(e.target.checked ? 'yes' : 'no'); flash(e.target.checked ? 'Personalisation is on.' : 'Personalisation is off and your saved activity was deleted.'); }} /> Personalise what I see (remember what I view and search)
        </label>
      </div>

      <div className="st-box" style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Link className="btn soft" href="/orders">My orders</Link><Link className="btn soft" href="/wishlist">Saved items</Link>
        {profile.role === 'seller' && <Link className="btn soft" href="/seller">My shop</Link>}
        <button className="btn ghost" onClick={async () => { await supabase.auth.signOut(); router.replace('/'); }}>Sign out</button>
      </div>
      <p className="muted small" style={{ marginTop: 14 }}>To link Google, email or phone sign-in methods, or to delete your account, use the Ebenoba app (Account tab).</p>
    </div>
  );
}
