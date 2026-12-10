'use client';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/session';
import { Grid } from './ProductCard';

// Personalised row for signed-in shoppers (same recommendation function the app uses).
export function Recommended() {
  const { session } = useSession();
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    if (!session) { setItems([]); return; }
    supabase.rpc('recommended_products', { p_limit: 10 }).then(({ data }) => setItems((data as any[]) ?? []));
  }, [session?.user.id]);
  if (!items.length) return null;
  return (<><h2 className="st-h2">Picked for you</h2><Grid items={items} /></>);
}
