'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRequireSignIn } from '@/lib/guard';
import { Grid } from '@/components/ProductCard';
import { FEED_COLS } from '@/lib/server';

export default function Wishlist() {
  const { session, loading } = useRequireSignIn();
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    if (!session) return;
    (async () => {
      const w = await supabase.from('wishlist_items').select('product_id').order('created_at', { ascending: false });
      const ids = (w.data ?? []).map((x: any) => x.product_id);
      if (!ids.length) return setItems([]);
      const { data } = await supabase.from('product_feed').select(FEED_COLS).in('id', ids);
      setItems(ids.map((i: string) => (data ?? []).find((p: any) => p.id === i)).filter(Boolean));
    })();
  }, [session?.user.id]);
  if (loading || !session || items === null) return <div className="st-skel" style={{ height: 200 }} />;
  if (!items.length) return <div className="st-empty"><h2>Nothing saved yet</h2><p>Tap “Save” on a product to keep it here.</p><Link className="btn" href="/">Browse products</Link></div>;
  return (<><h1>Saved items</h1><div style={{ marginTop: 14 }}><Grid items={items} /></div></>);
}
