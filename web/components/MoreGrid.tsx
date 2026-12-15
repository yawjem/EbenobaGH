'use client';
// "More to explore": the next 30 products load as the visitor scrolls near the end (keyset paging, newest first).
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { FeedProduct } from '@/lib/server';
import { Grid } from './ProductCard';

const PAGE = 30;
export function MoreGrid({ first, hide = [] }: { first: (FeedProduct & { created_at?: string })[]; hide?: string[] }) {
  const [items, setItems] = useState(first);
  const [done, setDone] = useState(first.length < PAGE);
  const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // hide what the rows above already showed, unless that would leave almost nothing (a small shop)
  const hidden = new Set(hide); const rest = items.filter((p) => !hidden.has(p.id)); const shown = rest.length >= 6 ? rest : items;
  const more = useCallback(async () => {
    if (busy || done) return;
    const last: any = items[items.length - 1]; if (!last?.created_at) { setDone(true); return; }
    setBusy(true); setFailed(false);
    const { data, error } = await supabase.rpc('catalog_page', { p_limit: PAGE, p_before: last.created_at, p_before_id: last.id });
    setBusy(false);
    if (error) return setFailed(true);
    const next = ((data as any)?.items ?? []) as any[];
    setItems((cur) => { const seen = new Set(cur.map((x) => x.id)); return [...cur, ...next.filter((x) => !seen.has(x.id))]; });
    if (next.length < PAGE) setDone(true);
  }, [items, busy, done]);
  useEffect(() => {
    const el = end.current; if (!el || done || failed) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) more(); }, { rootMargin: '600px' });
    io.observe(el); return () => io.disconnect();
  }, [more, done, failed]);
  return (<>
    <Grid items={shown} />
    <div ref={end} style={{ height: 1 }} />
    {busy && <p className="muted" style={{ textAlign: 'center' }}>Loading more…</p>}
    {failed && <p style={{ textAlign: 'center' }}><button className="btn ghost" onClick={more}>Could not load more. Try again</button></p>}
    {done && items.length > PAGE && <p className="muted" style={{ textAlign: 'center' }}>You have seen it all. <a href="/search">Search for something specific</a></p>}
  </>);
}
