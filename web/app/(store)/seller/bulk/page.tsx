'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { parseCsv } from '@/lib/csv';
import { num, toCsv, useMyShop } from '@/lib/seller';
import { ghs } from '@/lib/format';

const MAX_ROWS = 200;
const COLS = ['title', 'description', 'category', 'brand', 'price', 'sale_price', 'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'options', 'details', 'returnable', 'product_picture_url', 'box_picture_url', 'status'];

type Parsed = { line: number; title: string; errors: string[]; warnings: string[]; body?: any; variants?: { label: string; stock: number; price: number | null }[]; pics?: { use: string; box: string }; wantLive?: boolean };
type Result = { line: number; title: string; ok: boolean; note: string };

export default function Bulk() {
  const { shop } = useMyShop();
  const [cats, setCats] = useState<any[]>([]); const [brands, setBrands] = useState<any[]>([]);
  const [rows, setRows] = useState<Parsed[] | null>(null); const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<Result[] | null>(null); const [progress, setProgress] = useState(0);
  useEffect(() => {
    supabase.from('categories').select('id,name').order('name').then(({ data }) => setCats(data ?? []));
    supabase.from('brands').select('id,name').order('name').then(({ data }) => setBrands(data ?? []));
  }, []);
  if (!shop) return <div className="st-skel" style={{ height: 200 }} />;

  const template = () => {
    const ex = [
      COLS,
      ['Stainless steel flask 1L', 'Keeps drinks hot for 12 hours. Leak-proof lid.', cats[0]?.name ?? 'Home & Kitchen', '', '120', '99', '0.6', '25', '10', '10', 'Silver:10|Black:5', 'Capacity=1 L|Material=Stainless steel', 'yes', '', '', 'hidden'],
      ['Cotton T-shirt', 'Soft 100% cotton, round neck.', cats[0]?.name ?? 'Fashion', '', '60', '', '0.25', '30', '25', '3', 'S:10:60|M:20:60|L:15:65|XL:5:70', 'Fabric=Cotton', 'yes', '', '', 'hidden'],
    ];
    download('ebenoba-products-template.csv', toCsv(ex));
  };
  const download = (name: string, text: string) => {
    const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const categoryList = () => download('ebenoba-categories-and-brands.csv', toCsv([['Type', 'Name (copy it exactly into the sheet)'], ...cats.map((c) => ['Category', c.name]), ...brands.map((b) => ['Brand', b.name])]));

  const onFile = async (file?: File | null) => {
    setRows(null); setDone(null); setFileErr(null); if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setFileErr('That file is too large. Keep it under 2 MB (about 200 products).');
    if (/\.xlsx?$/i.test(file.name)) return setFileErr('That is an Excel file. In Excel choose File → Save As → “CSV UTF-8 (Comma delimited)”, then upload the .csv file.');
    const table = parseCsv(await file.text());
    if (table.length < 2) return setFileErr('The file has no products in it.');
    const head = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
    for (const need of ['title', 'price']) if (!head.includes(need)) return setFileErr(`The column “${need}” is missing. Download the template and keep its first row.`);
    if (table.length - 1 > MAX_ROWS) return setFileErr(`Too many rows. Up to ${MAX_ROWS} products at a time.`);
    const { data: existing } = await supabase.from('products').select('title').eq('shop_id', shop.id).limit(2000);
    const have = new Set((existing ?? []).map((p: any) => String(p.title).trim().toLowerCase()));
    const seen = new Set<string>();
    const byName = (list: any[], v: string) => list.find((x) => x.name.trim().toLowerCase() === v.trim().toLowerCase());

    setRows(table.slice(1).map((r, i): Parsed => {
      const g = (k: string) => (r[head.indexOf(k)] ?? '').trim();
      const errors: string[] = []; const warnings: string[] = [];
      const title = g('title');
      if (title.length < 2) errors.push('Name is missing');
      if (title.length > 200) errors.push('Name is too long');
      const price = num(g('price')); if (!(price > 0)) errors.push('Price must be above 0');
      const sale = g('sale_price') === '' ? null : num(g('sale_price'));
      if (sale !== null && (!(sale > 0) || sale >= price)) errors.push('Sale price must be lower than the price');
      const weight = g('weight_kg') === '' ? 0.5 : num(g('weight_kg'));
      if (!(weight > 0 && weight <= 1000)) errors.push('Weight must be between 0 and 1000 kg');
      if (g('weight_kg') === '') warnings.push('No weight: 0.5 kg assumed');
      const dim = (k: string) => { const t = g(k); if (t === '') return null; const n = num(t); if (!(n > 0 && n <= 1000)) errors.push(`${k} must be a number in cm`); return n; };
      const length_cm = dim('length_cm'), width_cm = dim('width_cm'), height_cm = dim('height_cm');
      const dimsGiven = [length_cm, width_cm, height_cm].filter((x) => x !== null).length;
      if (dimsGiven > 0 && dimsGiven < 3) errors.push('Give all three of length_cm, width_cm and height_cm, or none');
      if (dimsGiven === 0) warnings.push('No packed size (needed before it can go Live)');
      let category_id: string | null = null;
      if (g('category')) { const c = byName(cats, g('category')); if (c) category_id = c.id; else errors.push(`Category “${g('category')}” not found`); } else warnings.push('No category (needed before it can go Live)');
      let brand_id: string | null = null;
      if (g('brand')) { const b = byName(brands, g('brand')); if (b) brand_id = b.id; else warnings.push(`Brand “${g('brand')}” not found, left empty`); }
      // options: Label:stock or Label:stock:price, separated by |   (empty = one option "Default" with stock 0)
      const variants: { label: string; stock: number; price: number | null }[] = [];
      const optText = g('options');
      if (!optText) variants.push({ label: 'Default', stock: 0, price: null }), warnings.push('No options: one “Default” option with stock 0');
      else for (const part of optText.split('|')) {
        const [label, st, pr] = part.split(':').map((x) => x.trim());
        if (!label) continue;
        const stock = st === undefined || st === '' ? NaN : num(st);
        if (!Number.isInteger(stock) || stock < 0) { errors.push(`Stock for “${label}” must be a whole number`); continue; }
        const vp = pr === undefined || pr === '' ? null : num(pr);
        if (vp !== null && !(vp >= 0)) { errors.push(`Price for “${label}” is not a number`); continue; }
        variants.push({ label, stock, price: vp });
      }
      if (variants.length > 40) errors.push('Too many options (40 at most)');
      const specs: Record<string, string> = {};
      for (const part of g('details').split('|')) { const k = part.indexOf('='); if (k > 0 && part.slice(k + 1).trim()) specs[part.slice(0, k).trim()] = part.slice(k + 1).trim(); }
      if (Object.keys(specs).length > 12) errors.push('Too many details (12 at most)');
      const ret = g('returnable').toLowerCase(); const is_returnable = !['no', 'n', 'false', '0'].includes(ret);
      const use = g('product_picture_url'), box = g('box_picture_url');
      for (const u of [use, box]) if (u && !/^https:\/\/\S+$/i.test(u)) errors.push('Picture links must start with https://');
      if ((use && !box) || (!use && box)) warnings.push('Only one picture link: the other picture is added later by hand');
      const wantLive = g('status').toLowerCase() === 'live';
      if (wantLive && !(use && box && category_id && dimsGiven === 3)) warnings.push('“live” needs a category, packed size and both picture links: it will be saved as Hidden');
      const key = title.toLowerCase();
      if (title && (have.has(key) || seen.has(key))) warnings.push(have.has(key) ? 'A product with this name already exists in the shop' : 'The same name appears twice in this file');
      seen.add(key);
      return { line: i + 2, title: title || '(no name)', errors, warnings, variants, pics: { use, box }, wantLive,
        body: { title, description: g('description') || null, price, sale_price: sale, weight_kg: weight, length_cm, width_cm, height_cm, category_id, brand_id, is_returnable, specs, status: 'draft' } };
    }));
  };

  const run = async () => {
    if (!rows) return; setBusy(true); setDone(null); setProgress(0);
    const good = rows.filter((r) => !r.errors.length); const out: Result[] = [];
    for (let n = 0; n < good.length; n++) {
      const r = good[n]; let pid: string | undefined;
      try {
        const { data, error } = await supabase.from('products').insert({ ...r.body, shop_id: shop.id }).select('id').single();
        if (error) throw error; pid = data.id;
        const vs = r.variants!.map((v) => ({ product_id: pid, label: v.label, stock_qty: v.stock, price_override: v.price, is_active: true }));
        const e2 = (await supabase.from('product_variants').insert(vs)).error; if (e2) throw e2;
        let live = false;
        if (r.pics!.use && r.pics!.box) {
          const e3 = (await supabase.from('product_media').insert([
            { product_id: pid, url: r.pics!.use, kind: 'image', position: 0, is_primary: true, slot: 'in_use' },
            { product_id: pid, url: r.pics!.box, kind: 'image', position: 1, is_primary: false, slot: 'box' }])).error; if (e3) throw e3;
          if (r.wantLive && r.body.category_id) { const e4 = (await supabase.from('products').update({ status: 'active' }).eq('id', pid)).error; live = !e4; }
        }
        out.push({ line: r.line, title: r.title, ok: true, note: live ? 'Added and Live' : 'Added as Hidden' });
      } catch (e: any) {
        if (pid) await supabase.from('products').delete().eq('id', pid);   // never leave a half-made product behind
        out.push({ line: r.line, title: r.title, ok: false, note: e?.message ?? 'Could not be saved' });
      }
      setProgress(n + 1);
    }
    setDone(out); setBusy(false); setRows(null);
  };

  const bad = rows?.filter((r) => r.errors.length).length ?? 0; const good = (rows?.length ?? 0) - bad;
  return (
    <div style={{ maxWidth: 900 }}>
      <div className="sc-head"><h1>Upload a spreadsheet</h1><Link href="/seller/products" className="btn ghost">Back to products</Link></div>
      <div className="st-box">
        <b>How it works</b>
        <ol style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
          <li>Download the template and open it in Excel or Google Sheets. One product per row.</li>
          <li>Fill it in, then save as <b>CSV UTF-8</b>.</li>
          <li>Upload it here. Every row is checked first, and nothing is saved until “Add products” is pressed.</li>
          <li>Products arrive as <b>Hidden</b> drafts. Open each, add the two pictures, and press Publish. (Rows with both picture links and “live” in the status column can go Live directly.)</li>
        </ol>
        <div className="sc-actions" style={{ marginTop: 12 }}><button className="btn" onClick={template}>Download the template</button><button className="btn soft" onClick={categoryList}>Download the list of categories and brands</button></div>
      </div>
      <div className="st-box" style={{ marginTop: 12, fontSize: 13 }}>
        <b>The columns</b>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
          <li><b>title</b>, <b>price</b> are required. <b>sale_price</b> must be lower than price.</li>
          <li><b>category</b> and <b>brand</b>: the exact name from the list above.</li>
          <li><b>options</b>: <code>Label:stock</code> or <code>Label:stock:price</code>, separated by <code>|</code> — e.g. <code>Black:10|White:5</code> or <code>S:10:60|M:20:60</code>.</li>
          <li><b>details</b>: <code>Name=Value</code> separated by <code>|</code> — e.g. <code>Capacity=1 L|Colour=Red</code>.</li>
          <li><b>returnable</b>: yes or no. <b>weight_kg</b>: used for delivery pricing. <b>length_cm, width_cm, height_cm</b>: the packed size, which decides whether Ebenoba Rider can be offered.</li>
        </ul>
      </div>

      <label className="sc-lab">Choose the CSV file</label>
      <input type="file" accept=".csv,text/csv" className="st-input" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} disabled={busy} />
      {fileErr && <div className="st-note err">{fileErr}</div>}

      {rows && (<>
        <div className="st-note ok" style={{ marginTop: 14 }}><b>{good} ready to add</b>{bad ? <> · <span className="sc-bad">{bad} with problems (they are skipped)</span></> : null}</div>
        <div className="table-wrap"><table><thead><tr><th>Row</th><th>Product</th><th>Price</th><th>Check</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.line} className={r.errors.length ? 'sc-table-err' : ''}><td>{r.line}</td><td>{r.title}</td><td>{r.body?.price > 0 ? ghs(r.body.price) : ''}</td>
              <td>{r.errors.length ? <span className="sc-bad">{r.errors.join('. ')}</span> : <span className="sc-ok">OK</span>}{r.warnings.length ? <div className="muted" style={{ fontSize: 12 }}>{r.warnings.join('. ')}</div> : null}</td></tr>))}
        </tbody></table></div>
        <div className="sc-actions" style={{ marginTop: 14 }}><button className="btn" disabled={busy || !good} onClick={run}>{busy ? `Adding… ${progress}/${good}` : `Add ${good} product${good === 1 ? '' : 's'}`}</button>
          <button className="btn ghost" disabled={busy} onClick={() => setRows(null)}>Cancel</button></div>
        {bad > 0 && <p className="muted" style={{ fontSize: 13 }}>Fix the red rows in the spreadsheet and upload the file again. Rows already added are flagged as duplicates, so only upload the corrected rows next time.</p>}
      </>)}
      {done && (
        <div style={{ marginTop: 14 }}>
          <div className={`st-note ${done.every((d) => d.ok) ? 'ok' : 'gold'}`}><b>{done.filter((d) => d.ok).length} of {done.length} products added.</b> <Link href="/seller/products">Open the products →</Link></div>
          {done.filter((d) => !d.ok).map((d) => <div key={d.line} className="sc-bad" style={{ fontSize: 13 }}>Row {d.line} ({d.title}): {d.note}</div>)}
        </div>)}
    </div>
  );
}
