// Builds the home page rows so the same product does not show up in every row.
// Each row first takes products that no earlier row used; only if there are not enough does it reuse a few (at most `maxRepeat`).
// Rows are shuffled with a seed that changes daily (and per shopper), so the page feels fresh without flickering on every refresh.
export type HomeProduct = {
  id: string; title: string; price: number; display_price: number; image_url?: string | null; in_stock?: boolean;
  rating_avg?: number | null; rating_count?: number | null; category_id?: string | null; created_at?: string;
};
export type CatRow = { id: string; name: string; items: HomeProduct[] };

function rng(seed: string) {                      // small deterministic random generator (mulberry32 over a string hash)
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = <T,>(xs: T[], r: () => number) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Keep products from different categories apart: take them round-robin by category instead of in long runs. */
const spread = (xs: HomeProduct[]) => {
  const by = new Map<string, HomeProduct[]>(); xs.forEach((p) => { const k = p.category_id ?? '-'; (by.get(k) ?? by.set(k, []).get(k)!).push(p); });
  const q = [...by.values()]; const out: HomeProduct[] = [];
  while (q.some((l) => l.length)) for (const l of q) { const p = l.shift(); if (p) out.push(p); }
  return out;
};

export function mixHome(input: { featuredPool: HomeProduct[]; newest: HomeProduct[]; catRows?: CatRow[]; seed: string; size?: number; maxRepeat?: number }) {
  const size = input.size ?? 10, maxRepeat = input.maxRepeat ?? 2, r = rng(input.seed);
  const seen = new Set<string>();
  const take = (candidates: HomeProduct[], n = size) => {
    const fresh = candidates.filter((p) => !seen.has(p.id)); const out = fresh.slice(0, n);
    if (out.length < n) out.push(...candidates.filter((p) => seen.has(p.id) && !out.includes(p)).slice(0, Math.min(maxRepeat, n - out.length)));
    out.forEach((p) => seen.add(p.id)); return out;
  };
  const all = new Map<string, HomeProduct>(); [...input.newest, ...input.featuredPool, ...(input.catRows ?? []).flatMap((c) => c.items)].forEach((p) => all.set(p.id, p));
  const pool = [...all.values()];
  const off = (p: HomeProduct) => (p.price > 0 ? (p.price - p.display_price) / p.price : 0);

  const deals = take(shuffle(pool.filter((p) => off(p) > 0).sort((a, b) => off(b) - off(a)).slice(0, size * 3), r));
  const featured = take(spread(shuffle(input.featuredPool, r)));
  const fresh = take(input.newest);
  const topRated = take(pool.filter((p) => (p.rating_count ?? 0) >= 1 && (p.rating_avg ?? 0) >= 4).sort((a, b) => (b.rating_avg ?? 0) - (a.rating_avg ?? 0) || (b.rating_count ?? 0) - (a.rating_count ?? 0)).slice(0, size * 2).sort(() => r() - 0.5));
  const budget = take(spread(shuffle(pool.filter((p) => p.display_price <= 100), r)));
  const categories = shuffle((input.catRows ?? []).filter((c) => c.items.length >= 4), r).slice(0, 2)
    .map((c) => ({ id: c.id, name: c.name, items: take(shuffle(c.items, r), 8) })).filter((c) => c.items.length >= 3);
  return { deals, featured, fresh, topRated, budget, categories, shownIds: seen };
}

/** Category rows can arrive after the first screen is already shown: build them without disturbing the rows above. */
export function pickCategoryRows(catRows: CatRow[], shown: Set<string>, seed: string, rows = 2, maxRepeat = 2): { id: string; name: string; items: HomeProduct[] }[] {
  const r = rng(seed + '-cat'); const out: { id: string; name: string; items: HomeProduct[] }[] = [];
  for (const c of shuffle(catRows.filter((x) => x.items.length >= 4), r)) {
    if (out.length >= rows) break;
    const fresh = shuffle(c.items.filter((p) => !shown.has(p.id)), r); const items = fresh.slice(0, 8);
    if (items.length < 8) items.push(...c.items.filter((p) => shown.has(p.id)).slice(0, Math.min(maxRepeat, 8 - items.length)));
    if (items.length >= 3) { items.forEach((p) => shown.add(p.id)); out.push({ id: c.id, name: c.name, items }); }
  }
  return out;
}

/** "More to explore" hides what the rows above already showed, unless that would leave almost nothing (small shop). */
export function exploreList<T extends { id: string }>(items: T[], shown: Set<string>, minLeft = 6): T[] {
  const rest = items.filter((p) => !shown.has(p.id));
  return rest.length >= minLeft ? rest : items;
}

/** Day number plus an optional shopper id: stable during a day, different tomorrow and for other shoppers. */
export const homeSeed = (who?: string | null, d = new Date()) => `${Math.floor(d.getTime() / 86400000)}-${who ?? 'guest'}`;
