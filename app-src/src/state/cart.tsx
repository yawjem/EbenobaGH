// One cart everywhere. Signed in: the cart lives in the database (the website uses the same one), so it follows the person between phone and website.
// Signed out: a small list of {variant, qty} is kept on this phone; when the person signs in it is merged into their cart once.
// Prices and stock are never kept on the phone. They are read fresh from the database (cart_lookup / my_cart), and the checkout
// function re-prices everything again, so a tampered cart cannot change what is charged.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useAuth } from './auth';

export type CartItem = {
  variantId: string; productId: string; title: string; variantLabel: string;
  price: number; image: string | null; qty: number; stock: number; shopName: string;
};
type Ctx = {
  items: CartItem[]; count: number; subtotal: number; ready: boolean;
  add: (i: Omit<CartItem, 'qty'>, qty?: number) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
};
const KEY = 'cart_guest_v2';
type Line = { variant_id: string; qty: number };
const CartCtx = createContext<Ctx>(null as any);
export const useCart = () => useContext(CartCtx);

const readLocal = async (): Promise<Line[]> => { try { const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeLocal = (l: Line[]) => AsyncStorage.setItem(KEY, JSON.stringify(l)).catch(() => {});
const fromRow = (r: any): CartItem => ({ variantId: r.variant_id, productId: r.product_id, title: r.title, variantLabel: r.variant_label, price: Number(r.price), image: r.image, qty: r.qty, stock: r.stock, shopName: r.shop_name });

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const uid = session?.user.id ?? null;
  const uidRef = useRef<string | null>(null); uidRef.current = uid;
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  // older app versions kept the whole cart (with prices) under 'cart_v1': move it over once
  const migrated = useRef(false);

  const refresh = useCallback(async () => {
    const mine = uidRef.current;
    const { data, error } = mine ? await supabase.rpc('my_cart') : await supabase.rpc('cart_lookup', { p_items: await readLocal() });
    if (error || uidRef.current !== mine) { setReady(true); return; }
    setItems(((data as any[]) ?? []).map(fromRow)); setReady(true);
  }, []);

  useEffect(() => {
    if (loading) return;
    let alive = true;
    (async () => {
      if (!migrated.current) {
        migrated.current = true;
        try {
          const old = JSON.parse((await AsyncStorage.getItem('cart_v1')) ?? '[]');
          if (Array.isArray(old) && old.length) {
            const lines = [...(await readLocal()), ...old.filter((o: any) => o?.variantId).map((o: any) => ({ variant_id: o.variantId, qty: Number(o.qty) || 1 }))];
            await writeLocal(lines);
          }
          await AsyncStorage.removeItem('cart_v1');
        } catch { /* ignore */ }
      }
      if (uid) {
        const guest = await readLocal();
        if (guest.length) { const { error } = await supabase.rpc('cart_merge', { p_items: guest }); if (!error) await writeLocal([]); }
      }
      if (alive) await refresh();
    })();
    return () => { alive = false; };
  }, [uid, loading, refresh]);

  // a change made on the website shows up here without reopening the app
  useEffect(() => {
    if (!uid) return;
    let t: any;
    const ch = supabase.channel('cart-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${uid}` }, () => { clearTimeout(t); t = setTimeout(refresh, 300); })
      .subscribe();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => { clearTimeout(t); supabase.removeChannel(ch); sub.remove(); };
  }, [uid, refresh]);

  const write = useCallback(async (variantId: string, qty: number) => {
    if (uidRef.current) {
      const { error } = await supabase.rpc('cart_set', { p_variant: variantId, p_qty: qty });
      if (error) console.warn('cart_set', error.message);
    } else {
      const l = (await readLocal()).filter((x) => x.variant_id !== variantId);
      if (qty > 0) l.push({ variant_id: variantId, qty });
      await writeLocal(l);
    }
  }, []);

  const value = useMemo<Ctx>(() => ({
    items, ready,
    count: items.reduce((n, i) => n + i.qty, 0),
    subtotal: items.reduce((n, i) => n + i.qty * i.price, 0),
    add: (i, qty = 1) => {
      const cur = items.find((c) => c.variantId === i.variantId)?.qty ?? 0;
      const next = Math.min(cur + qty, i.stock || 99);
      setItems((l) => (cur ? l.map((c) => (c.variantId === i.variantId ? { ...c, qty: next } : c)) : [...l, { ...i, qty: next }]));
      write(i.variantId, next).then(refresh);
    },
    setQty: (id, qty) => {
      const it = items.find((c) => c.variantId === id); if (!it) return;
      const next = Math.max(1, Math.min(qty, it.stock || 99));
      setItems((l) => l.map((c) => (c.variantId === id ? { ...c, qty: next } : c)));
      write(id, next).then(refresh);
    },
    remove: (id) => { setItems((l) => l.filter((c) => c.variantId !== id)); write(id, 0).then(refresh); },
    clear: () => { items.forEach((i) => write(i.variantId, 0)); setItems([]); },
  }), [items, ready, refresh, write]);

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}
