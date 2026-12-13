'use client';
// "Pin your exact spot" for the website: an OpenStreetMap map with a fixed pin in the centre. Drag the map until the pin is on the door.
import { useEffect, useRef, useState } from 'react';

export type Pin = { lat: number; lng: number; accuracy?: number | null };
declare global { interface Window { L?: any } }

function loadLeaflet(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.L) return Promise.resolve(window.L);
  return new Promise((resolve, reject) => {
    if (!document.getElementById('leaflet-css')) {
      const l = document.createElement('link'); l.id = 'leaflet-css'; l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
    }
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    s.onload = () => resolve(window.L); s.onerror = reject; document.head.appendChild(s);
  });
}

export function MapPinPicker({ start, value, onChange }: { start: [number, number]; value: Pin | null; onChange: (p: Pin | null) => void }) {
  const box = useRef<HTMLDivElement>(null); const map = useRef<any>(null);
  const [note, setNote] = useState<string | null>(null); const [failed, setFailed] = useState(false); const [locating, setLocating] = useState(false);
  const located = useRef(0); const acc = useRef<number | null>(null); const quiet = useRef(Date.now() + 800);   // moves made by the page itself (first load, re-centering) are not the customer choosing a spot

  useEffect(() => {
    let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !box.current || map.current) return;
      const c: [number, number] = value ? [value.lat, value.lng] : start;
      const m = L.map(box.current).setView(c, value ? 18 : 14); map.current = m;
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      m.on('moveend', () => {
        if (Date.now() < quiet.current) return;
        const p = m.getCenter();
        if (Date.now() - located.current > 3000) acc.current = null;
        if (m.getZoom() < 15) { onChange(null); setNote('Zoom in until the street is visible, then place the pin.'); return; }
        onChange({ lat: p.lat, lng: p.lng, accuracy: acc.current }); setNote(null);
      });
    }).catch(() => setFailed(true));
    return () => { dead = true; if (map.current) { map.current.remove(); map.current = null; } };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // the region or city changed in the form: move the map there, as long as no spot has been chosen yet
  useEffect(() => { if (map.current && !value) { quiet.current = Date.now() + 800; map.current.setView(start, 14); } }, [start[0], start[1]]);   // eslint-disable-line react-hooks/exhaustive-deps

  const mine = () => {
    if (!navigator.geolocation) return setNote('This browser cannot share a location. Drag the map instead.');
    setLocating(true); setNote(null);
    navigator.geolocation.getCurrentPosition((p) => {
      setLocating(false); quiet.current = 0; acc.current = p.coords.accuracy ?? null; located.current = Date.now();
      map.current?.setView([p.coords.latitude, p.coords.longitude], 18);
      if ((p.coords.accuracy ?? 0) > 80) setNote('Your device could only find you roughly. Drag the map so the pin sits exactly on your door.');
    }, () => { setLocating(false); setNote('Location was not shared. Drag the map to your door instead.'); }, { enableHighAccuracy: true, timeout: 15000 });
  };

  if (failed) return <div className="st-note err">The map could not load. Check the connection and try again.</div>;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontWeight: 700 }}>Pin your exact location</div>
      <div className="muted small" style={{ margin: '2px 0 8px' }}>Drag the map so the red pin sits on your door or gate. The rider sees this exact spot.</div>
      <div style={{ position: 'relative', height: 320, borderRadius: 12, overflow: 'hidden', border: '1px solid #ddd' }}>
        <div ref={box} style={{ position: 'absolute', inset: 0 }} />
        <svg viewBox="0 0 34 44" width="34" height="44" style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -17, marginTop: -44, zIndex: 1000, pointerEvents: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.45))' }}>
          <path d="M17 43C17 43 2 27 2 16a15 15 0 0 1 30 0c0 11-15 27-15 27z" fill="#D50100" stroke="#fff" strokeWidth="2.5" /><circle cx="17" cy="16" r="6" fill="#fff" /></svg>
      </div>
      {note && <div className="muted small" style={{ marginTop: 6, color: '#8a6100' }}>{note}</div>}
      <button type="button" className="btn soft sm" style={{ marginTop: 8 }} disabled={locating} onClick={mine}>{locating ? 'Finding you…' : '📍 Use my current location'}</button>
      {value && <div className="muted small" style={{ marginTop: 6 }}>Pinned: {value.lat.toFixed(5)}, {value.lng.toFixed(5)}</div>}
    </div>
  );
}
