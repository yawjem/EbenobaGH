import { mixHome, exploreList, homeSeed } from '../../../web/lib/homeMix.ts';
import { test, expect } from 'bun:test';
const mk = (i: number, o: any = {}) => ({ id: 'p' + i, title: 'P' + i, price: 100 + i, display_price: 100 + i, category_id: 'c' + (i % 5), created_at: new Date(2026, 0, 1, 0, i).toISOString(), ...o });
test('rows do not repeat much and vary by seed', () => {
  const newest = Array.from({ length: 60 }, (_, i) => mk(i, i % 3 === 0 ? { display_price: 80 + i / 2, price: 100 + i } : i % 7 === 0 ? { rating_avg: 4.8, rating_count: 3 } : {}));
  const feat = newest.filter((_, i) => i % 4 === 0);
  const a = mixHome({ featuredPool: feat, newest, seed: 'day1-x' });
  const rows = [a.deals, a.featured, a.fresh, a.topRated, a.budget];
  const ids = rows.flat().map((p) => p.id);
  const dup = ids.length - new Set(ids).size;
  expect(dup).toBeLessThanOrEqual(rows.length * 2);            // moderation: a few repeats at most, row by row
  expect(a.deals.length).toBe(10); expect(a.fresh[0].id).not.toBe(undefined);
  const b = mixHome({ featuredPool: feat, newest, seed: 'day2-x' });
  expect(b.featured.map((p) => p.id).join()).not.toBe(a.featured.map((p) => p.id).join());
  expect(mixHome({ featuredPool: feat, newest, seed: 'day1-x' }).featured.map((p) => p.id)).toEqual(a.featured.map((p) => p.id));   // stable within a day
});
test('a tiny shop still fills every row and explore falls back', () => {
  const few = Array.from({ length: 5 }, (_, i) => mk(i));
  const m = mixHome({ featuredPool: few, newest: few, seed: 's' });
  expect(m.fresh.length).toBeGreaterThan(0);
  expect(exploreList(few, m.shownIds).length).toBe(5);
  expect(homeSeed('u1', new Date(86400000 * 3))).toBe('3-u1');
});
import { pickCategoryRows } from '../../../web/lib/homeMix.ts';
test('category rows arriving later do not disturb the shown rows', () => {
  const rows = [0, 1, 2].map((c) => ({ id: 'c' + c, name: 'Cat' + c, items: Array.from({ length: 10 }, (_, i) => mk(c * 100 + i, { category_id: 'c' + c })) }));
  const shown = new Set<string>(['p0', 'p1', 'p2']);
  const out = pickCategoryRows(rows as any, shown, 'seed');
  expect(out.length).toBe(2);
  for (const r of out) expect(r.items.length).toBeGreaterThanOrEqual(3);
  expect(pickCategoryRows(rows as any, new Set(['p0']), 'seed').map((r) => r.id)).toEqual(pickCategoryRows(rows as any, new Set(['p0']), 'seed').map((r) => r.id));
});
