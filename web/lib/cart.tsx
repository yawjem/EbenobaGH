'use client';
// One cart everywhere. Signed in: the cart lives in the database (the app uses the same one), so it follows the person between phone and website.
// Signed out: a small list of {variant, qty} is kept in this browser; when the person signs in it is merged into their cart once.
// Prices and stock are never kept on the device. They are read fresh from the database every time (cart_lookup / my_cart).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';
import { useSession } from './session';

export type CartItem = { variantId: string; productId: string; title: string; variantLabel: string; price: number; image: string | null; qty: number; stock: number; shopName: string };
type Ctx = {
  items: CartItem[]; count: number; subtotal: number; ready: boolean;
  add: (i: Omit<CartItem, 'qty'>, qty?: number) => Promise<void>;
  setQty: (variantId: string, qty: number) => Promise<void>;
  remove: (variantId: string) => Promise<void>;
  refresh: () => Promise<void>;
};
const C = createContext<Ctx>(null as any);
export const useCart = () => useContext(C);

const KEY = 'eb_guest_cart_v1';
const readLocal = (): { variant_id: string; qty: number }[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const writeLocal = (l: { variant_id: string; qty: number }[]) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* private mode */ } };
const fromRow = (r: any): CartItem => ({ variantId: r.variant_id, productId: r.product_id, title: r.title, variantLabel: r.variant_label, price: Number(r.price), image: r.image, qty: r.qty, stock: r.stock, shopName: r.shop_name });

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session, loading } = useSession();
  const uid = session?.user.id ?? null;
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const uidRef = useRef<string | null>(null); uidRef.current = uid;

  const refresh = useCallback(async () => {
    const mine = uidRef.current;
    const { data, error } = mine ? await supabase.rpc('my_cart') : await supabase.rpc('cart_lookup', { p_items: readLocal() });
    if (error || uidRef.current !== mine) return;
    setItems(((data as any[]) ?? []).map(fromRow));
    setReady(true);
  }, []);

  // sign-in / sign-out: merge the guest cart once, then show the right cart
  useEffect(() => {
    if (loading) return;
    let alive = true;
    (async () => {
      if (uid) {
        const guest = readLocal();
        if (guest.length) { const { error } = await supabase.rpc('cart_merge', { p_items: guest }); if (!error) writeLocal([]); }
      }
      if (alive) await refresh();
    })();
    return () => { alive = false; };
  }, [uid, loading, refresh]);

  // changes made on another device (the app) show up here without a refresh
  useEffect(() => {
    if (!uid) return;
    let t: any;
    const ch = supabase.channel('cart-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${uid}` }, () => { clearTimeout(t); t = setTimeout(refresh, 300); })
      .subscribe();
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); };
  }, [uid, refresh]);

  // guests: other tabs of this browser
  useEffect(() => {
    if (uid) return;
    const on = (e: StorageEvent) => { if (e.key === KEY) refresh(); };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, [uid, refresh]);

  const write = useCallback(async (variantId: string, qty: number) => {
    if (uidRef.current) {
      const { error } = await supabase.rpc('cart_set', { p_variant: variantId, p_qty: qty });
      if (error) console.error('cart_set', error.message);
    } else {
      const l = readLocal().filter((x) => x.variant_id !== variantId);
      if (qty > 0) l.push({ variant_id: variantId, qty });
      writeLocal(l);
    }
  }, []);

  const value = useMemo<Ctx>(() => ({
    items, ready,
    count: items.reduce((n, i) => n + i.qty, 0),
    subtotal: items.reduce((n, i) => n + i.qty * i.price, 0),
    refresh,
    add: async (i, qty = 1) => {
      const cur = items.find((c) => c.variantId === i.variantId)?.qty ?? 0;
      const next = Math.min(cur + qty, i.stock || 99);
      setItems((l) => (cur ? l.map((c) => (c.variantId === i.variantId ? { ...c, qty: next } : c)) : [...l, { ...i, qty: next }]));   // instant
      await write(i.variantId, next); await refresh();
    },
    setQty: async (id, qty) => {
      const it = items.find((c) => c.variantId === id); if (!it) return;
      const next = Math.max(1, Math.min(qty, it.stock || 99));
      setItems((l) => l.map((c) => (c.variantId === id ? { ...c, qty: next } : c)));
      await write(id, next); await refresh();
    },
    remove: async (id) => { setItems((l) => l.filter((c) => c.variantId !== id)); await write(id, 0); await refresh(); },
  }), [items, ready, refresh, write]);

  return <C.Provider value={value}>{children}</C.Provider>;
}
