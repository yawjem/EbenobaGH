'use client';
import { useRef, useState } from 'react';
import { prepareImage } from '@/lib/seller';

// "Upload a clear photo" / "Take a clear picture" chooser. Works on computers (file dialog) and phones (gallery or camera).
export function PhotoButton({ children, onPicked, className, label }: { children: React.ReactNode; onPicked: (b: Blob) => void; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const up = useRef<HTMLInputElement>(null); const cam = useRef<HTMLInputElement>(null);
  const take = async (f?: File | null) => {
    setOpen(false); if (!f) return;
    try { setErr(null); onPicked(await prepareImage(f)); } catch (e: any) { setErr(e?.message ?? 'That picture could not be used.'); }
  };
  return (
    <span style={{ position: 'relative', display: 'inline-block', width: className === 'fill' ? '100%' : undefined }}>
      <button type="button" className={className === 'fill' ? 'sc-slot-btn' : className} aria-label={label} onClick={() => setOpen(!open)}>{children}</button>
      {open && (<>
        <span className="sc-pop-back" onClick={() => setOpen(false)} />
        <span className="sc-pop" role="menu">
          <button type="button" onClick={() => up.current?.click()}>Upload a clear photo</button>
          <button type="button" onClick={() => cam.current?.click()}>Take a clear picture</button>
          <button type="button" className="muted" onClick={() => setOpen(false)}>Cancel</button>
        </span></>)}
      <input ref={up} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      {err && <span className="sc-err">{err}</span>}
    </span>
  );
}
