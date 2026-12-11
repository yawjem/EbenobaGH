'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { num, SmartListing, takeSmartDraft, uploadImage, useMyShop } from '@/lib/seller';
import { PhotoButton } from './PhotoButton';

// A picture is either already stored (url, maybe id) or a new file waiting to be uploaded on save.
type Img = { id?: string; url: string; blob?: Blob };
type Variant = { id?: string; label: string; stock: string; price: string };
type Spec = { name: string; value: string };
const MAX_VIEWS = 4;
const SALE_LENGTHS: [string, number | null][] = [['No end date', null], ['3 days', 3], ['7 days', 7], ['14 days', 14], ['30 days', 30]];
const withPreview = (blob: Blob, prev?: Img | null): Img => ({ id: prev?.id, url: URL.createObjectURL(blob), blob });

export default function ProductForm({ productId, cloneFrom }: { productId?: string; cloneFrom?: string }) {
  const id = productId;
  const router = useRouter();
  const { shop } = useMyShop();
  const [ready, setReady] = useState(!id && !cloneFrom);
  const [cloned, setCloned] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [cats, setCats] = useState<any[]>([]); const [brands, setBrands] = useState<any[]>([]);
  const [removedImgs, setRemovedImgs] = useState<string[]>([]); const [removedVariants, setRemovedVariants] = useState<string[]>([]);
  const [origStatus, setOrigStatus] = useState<string | undefined>();
  const [boxImg, setBoxImg] = useState<Img | null>(null); const [useImg, setUseImg] = useState<Img | null>(null);
  const [f, setF] = useState({ title: '', description: '', weight: '0.5', length: '', width: '', height: '', price: '', sale_price: '', sale_days: undefined as number | null | undefined, category_id: '' as string, brand_id: '' as string, status: 'active', is_returnable: true });
  const [imgs, setImgs] = useState<Img[]>([]);
  const [variants, setVariants] = useState<Variant[]>([{ label: 'Default', stock: '1', price: '' }]);
  const [specs, setSpecs] = useState<Spec[]>([]);
  const [smart, setSmart] = useState<SmartListing | null>(null);
  const [ai, setAi] = useState<Set<string>>(new Set());
  const [reviewed, setReviewed] = useState(false);
  const took = useRef(false);

  // Smart Add hands over its draft once. Its pictures are already uploaded, so they only need linking.
  useEffect(() => {
    if (id || took.current) return; took.current = true;
    const d = takeSmartDraft(); if (!d) return;
    const L = d.listing; setSmart(L);
    setF((p) => ({ ...p, title: L.title ?? '', description: L.description ?? '', category_id: L.category_id ?? '', brand_id: L.brand_id ?? '', weight: L.weight_kg ? String(L.weight_kg) : '' }));
    setSpecs(L.specs ?? []);
    setVariants(L.variants?.length ? L.variants.map((label) => ({ label, stock: '', price: '' })) : [{ label: 'Default', stock: '', price: '' }]);
    setUseImg({ url: d.photos[0] }); setBoxImg(d.photos[1] ? { url: d.photos[1] } : null);
    setImgs(d.photos.slice(2, 2 + MAX_VIEWS).map((url) => ({ url })));
    setAi(new Set([L.title && 'title', L.description && 'description', L.category_id && 'category', L.brand_id && 'brand', L.weight_kg && 'weight', L.specs?.length && 'specs'].filter(Boolean) as string[]));
  }, [id]);
  const touch = (k: string) => { if (ai.has(k)) { const n = new Set(ai); n.delete(k); setAi(n); } };

  useEffect(() => {
    supabase.from('categories').select('id,name').order('name').then(({ data }) => setCats(data ?? []));
    supabase.from('brands').select('id,name').order('name').then(({ data }) => setBrands(data ?? []));
  }, []);

  // "Duplicate": opens a NEW product pre-filled from an existing one. Nothing is saved until Publish / Save is pressed.
  useEffect(() => {
    if (id || !cloneFrom || !shop) return;
    (async () => {
      const { data } = await supabase.from('products').select('*, product_media(id,url,position,slot), product_variants(label,price_override,is_active)').eq('id', cloneFrom).eq('shop_id', shop.id).maybeSingle();
      if (!data) { router.replace('/seller/products'); return; }
      setF({ title: data.title, description: data.description ?? '', weight: String(data.weight_kg ?? 0.5), length: data.length_cm != null ? String(data.length_cm) : '', width: data.width_cm != null ? String(data.width_cm) : '', height: data.height_cm != null ? String(data.height_cm) : '', price: String(data.price), sale_price: '', sale_days: undefined,
        category_id: data.category_id ?? '', brand_id: data.brand_id ?? '', status: 'active', is_returnable: data.is_returnable });
      const media = [...data.product_media].sort((a: any, b: any) => a.position - b.position);
      const one = (slot: string) => { const m = media.find((x: any) => x.slot === slot); return m ? { url: m.url } : null; };   // same picture files, new rows
      setBoxImg(one('box')); setUseImg(one('in_use'));
      setImgs(media.filter((m: any) => m.slot === 'view').slice(0, MAX_VIEWS).map((m: any) => ({ url: m.url })));
      // options are copied, but stock is left empty on purpose: it has to be typed in for the new product
      const vs = data.product_variants.filter((v: any) => v.is_active).map((v: any) => ({ label: v.label, stock: '', price: v.price_override != null ? String(v.price_override) : '' }));
      setVariants(vs.length ? vs : [{ label: 'Default', stock: '', price: '' }]);
      setSpecs(Object.entries(data.specs ?? {}).map(([name, value]) => ({ name, value: String(value) })));
      setCloned(true); setReady(true);
    })();
  }, [id, cloneFrom, shop?.id]);

  useEffect(() => {
    if (!id || !shop) return;
    (async () => {
      const { data } = await supabase.from('products').select('*, product_media(id,url,position,is_primary,slot), product_variants(id,label,stock_qty,price_override,is_active)').eq('id', id).eq('shop_id', shop.id).maybeSingle();
      if (!data) { router.replace('/seller/products'); return; }
      setOrigStatus(data.status);
      setF({ title: data.title, description: data.description ?? '', weight: String(data.weight_kg ?? 0.5), length: data.length_cm != null ? String(data.length_cm) : '', width: data.width_cm != null ? String(data.width_cm) : '', height: data.height_cm != null ? String(data.height_cm) : '', price: String(data.price), sale_price: data.sale_price ? String(data.sale_price) : '', sale_days: undefined,
        category_id: data.category_id ?? '', brand_id: data.brand_id ?? '', status: data.status, is_returnable: data.is_returnable });
      const media = [...data.product_media].sort((a: any, b: any) => a.position - b.position);
      const one = (slot: string) => { const m = media.find((x: any) => x.slot === slot); return m ? { id: m.id, url: m.url } : null; };
      setBoxImg(one('box')); setUseImg(one('in_use'));
      setImgs(media.filter((m: any) => m.slot === 'view').map((m: any) => ({ id: m.id, url: m.url })));
      const vs = data.product_variants.filter((v: any) => v.is_active).map((v: any) => ({ id: v.id, label: v.label, stock: String(v.stock_qty), price: v.price_override != null ? String(v.price_override) : '' }));
      setVariants(vs.length ? vs : [{ label: 'Default', stock: '0', price: '' }]);
      setSpecs(Object.entries(data.specs ?? {}).map(([name, value]) => ({ name, value: String(value) })));
      setReady(true);
    })();
  }, [id, shop?.id]);

  if (!shop || !ready) return <div className="st-skel" style={{ height: 300 }} />;

  const setVar = (i: number, patch: Partial<Variant>) => setVariants(variants.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  const removeVar = (i: number) => { const v = variants[i]; if (v.id) setRemovedVariants([...removedVariants, v.id]); setVariants(variants.filter((_, k) => k !== i)); };
  const removeImage = (i: number) => { const im = imgs[i]; if (im.id) setRemovedImgs([...removedImgs, im.id]); setImgs(imgs.filter((_, k) => k !== i)); };

  const save = async () => {
    setErr(null);
    const price = num(f.price); const sale = f.sale_price.trim() === '' ? null : num(f.sale_price);
    if (f.title.trim().length < 2) return setErr('Add a product name.');
    if (!(price > 0)) return setErr('Enter a price above 0.');
    if (sale !== null && (!(sale > 0) || sale >= price)) return setErr('The sale price must be lower than the price.');
    const active = variants.filter((v) => v.label.trim());
    if (!active.length) return setErr('Add at least one option (e.g. “Default”) with its stock.');
    for (const v of active) {
      if (!Number.isInteger(num(v.stock)) || num(v.stock) < 0) return setErr(`Check the stock for “${v.label}”. Use a whole number, 0 or more.`);
      if (v.price.trim() !== '' && !(num(v.price) >= 0)) return setErr(`Check the price for “${v.label}”.`);
    }
    const weight = num(f.weight);
    if (!(weight > 0 && weight <= 1000)) return setErr('Enter the weight in kg. It is used to price international delivery. A phone is about 0.3, a blender about 3.');
    const dimVals = [f.length, f.width, f.height].map((x) => (x.trim() === '' ? null : num(x)));
    if (dimVals.some((x) => x !== null && !(x > 0 && x <= 1000))) return setErr('Check the packed size. Each side is a number in cm, between 0 and 1000.');
    if (dimVals.some((x) => x === null) && dimVals.some((x) => x !== null)) return setErr('Fill in all three sides of the packed size (length, width, height), or leave all three empty.');
    if (f.status === 'active' && dimVals.some((x) => x === null)) return setErr('Enter the packed size (length, width and height in cm). It decides which delivery methods the customer can choose.');
    if (f.status === 'active' && (!boxImg || !useImg)) return setErr('Two pictures are required: one of the product in its box and one out of the box or in use. Or set the product to Hidden for now.');

    setBusy(true);
    let createdNow = false; let pid: string | undefined = id;
    try {
      const body: any = {
        title: f.title.trim(), description: f.description.trim() || null, price, category_id: f.category_id || null, brand_id: f.brand_id || null,
        // going Live is the LAST step (after the pictures are saved), so the database can check the two required photos exist
        status: f.status === 'active' && origStatus !== 'active' ? (origStatus ?? 'draft') : f.status,
        is_returnable: f.is_returnable, weight_kg: weight, length_cm: dimVals[0], width_cm: dimVals[1], height_cm: dimVals[2],
        specs: Object.fromEntries(specs.filter((x) => x.name.trim() && x.value.trim()).map((x) => [x.name.trim(), x.value.trim()])),
        sale_price: sale,
      };
      if (sale === null) { body.sale_starts_at = null; body.sale_ends_at = null; }
      else if (f.sale_days !== undefined || !id) { body.sale_starts_at = new Date().toISOString(); body.sale_ends_at = f.sale_days ? new Date(Date.now() + f.sale_days * 86400000).toISOString() : null; }

      if (pid) { const { error } = await supabase.from('products').update(body).eq('id', pid); if (error) throw error; }
      else { const { data, error } = await supabase.from('products').insert({ ...body, shop_id: shop.id }).select('id').single(); if (error) throw error; pid = data.id; createdNow = true; }

      // options: removed ones are switched off (past orders may use them), never deleted
      for (const v of active) {
        const row = { label: v.label.trim(), stock_qty: num(v.stock), price_override: v.price.trim() === '' ? null : num(v.price), is_active: true };
        const { error } = v.id ? await supabase.from('product_variants').update(row).eq('id', v.id) : await supabase.from('product_variants').insert({ ...row, product_id: pid });
        if (error) throw error;
      }
      if (removedVariants.length) { const { error } = await supabase.from('product_variants').update({ is_active: false }).in('id', removedVariants); if (error) throw error; }

      if (removedImgs.length) { const { error } = await supabase.from('product_media').delete().in('id', removedImgs); if (error) throw error; }
      const saveSlot = async (im: Img | null, slot: 'box' | 'in_use', position: number) => {
        if (!im) return;
        const row: any = { position, is_primary: slot === 'in_use' };
        if (im.blob) row.url = await uploadImage('product-media', `${shop.id}/${pid}`, im.blob);
        else if (!im.id) row.url = im.url;
        const { error } = im.id ? await supabase.from('product_media').update(row).eq('id', im.id) : await supabase.from('product_media').insert({ ...row, product_id: pid, kind: 'image', slot });
        if (error) throw error;
      };
      await saveSlot(useImg, 'in_use', 0);
      await saveSlot(boxImg, 'box', 1);
      for (let i = 0; i < imgs.length; i++) {
        const im = imgs[i];
        if (im.id) { const { error } = await supabase.from('product_media').update({ position: 2 + i, is_primary: false }).eq('id', im.id); if (error) throw error; }
        else {
          const url = im.blob ? await uploadImage('product-media', `${shop.id}/${pid}`, im.blob) : im.url;
          const { error } = await supabase.from('product_media').insert({ product_id: pid, url, kind: 'image', position: 2 + i, is_primary: false, slot: 'view' }); if (error) throw error;
        }
      }
      if (body.status !== f.status) { const { error } = await supabase.from('products').update({ status: f.status }).eq('id', pid!); if (error) throw error; }
      router.push('/seller/products');
    } catch (e: any) {
      // a brand-new product that failed half-way is removed, so retrying never leaves a duplicate
      if (createdNow && pid) await supabase.from('products').delete().eq('id', pid);
      setErr('Could not save: ' + (e?.message ?? String(e)));
      setBusy(false);
    }
  };

  const strict = !id;
  const live = variants.filter((v) => v.label.trim());
  const need: string[] = [];
  if (f.title.trim().length < 2) need.push('Product name');
  if (strict && f.description.trim().length < 10) need.push('Description');
  if (strict && !f.category_id) need.push('Category');
  if (!(num(f.weight) > 0 && num(f.weight) <= 1000)) need.push('Weight');
  if ([f.length, f.width, f.height].some((x) => !(num(x) > 0 && num(x) <= 1000))) need.push('Packed size');
  if (!(num(f.price) > 0)) need.push('Price');
  if (!live.length || live.some((v) => v.stock.trim() === '' || !Number.isInteger(num(v.stock)) || num(v.stock) < 0)) need.push('Stock for each option');
  if (!boxImg || !useImg) need.push('Two pictures');
  if (smart && !reviewed) need.push('Tick “I have checked the details”');
  const blocked = f.status === 'active' && need.length > 0;
  const flag = (n: string) => (smart && need.includes(n) ? 'sc-flag' : '');
  const Tag = ({ k }: { k: string }) => (ai.has(k) ? <span className="sc-ai">✨ Smart Add</span> : null);

  const Slot = ({ title, hint, img, set }: { title: string; hint: string; img: Img | null; set: (i: Img) => void }) => (
    <div className={`sc-slot ${img ? '' : 'empty'}`}>
      <PhotoButton className="fill" label={`${title} picture`} onPicked={(b) => set(withPreview(b, img))}>
        {img ? <img src={img.url} alt="" /> : <span className="sc-add">📷<b>Add photo</b></span>}
      </PhotoButton>
      <div className="sc-slot-cap"><b>{title} <span style={{ color: 'var(--primary)' }}>*</span></b><small>{img ? 'Click to replace' : hint}</small></div>
    </div>);

  return (
    <div style={{ maxWidth: 780 }}>
      <h1>{id ? 'Edit product' : cloned ? 'Duplicate product' : 'Add product'}</h1>
      {cloned && <div className="st-note gold"><b>This is a copy.</b> Nothing is saved yet. Change the name and details, type in the stock for each option, then press Publish.</div>}
      {smart && (
        <div className="st-note gold">
          <b>✨ Smart Add drafted this from the pictures</b>
          <p style={{ margin: '6px 0 0' }}>Please read every field and correct anything that is wrong. Fields outlined in red are things it could not find, or that only the seller knows.</p>
          {smart.confidence === 'low' && <p style={{ margin: '6px 0 0' }}><b>Smart Add was not very sure about this one. Check it carefully.</b></p>}
          {smart.photo_problems?.map((t, i) => <p key={i} style={{ margin: '4px 0 0', fontSize: 13 }}>• {t}</p>)}
        </div>)}

      <label className="sc-lab">Pictures</label>
      <p className="muted" style={{ margin: '2px 0 0', fontSize: 13 }}>Buyers trust products with clear photos. The first two are required to publish.</p>
      <div className="sc-slots">
        <Slot title="In the box" hint="The product in its packaging" img={boxImg} set={setBoxImg} />
        <Slot title="Out of the box / in use" hint="Unpacked, or being used" img={useImg} set={setUseImg} />
      </div>
      <label className="sc-lab">More views (optional, up to {MAX_VIEWS})</label>
      <div className="sc-views">
        {imgs.map((im, i) => (
          <div key={im.url + i} className="sc-view"><img src={im.url} alt="" /><button type="button" aria-label="Remove picture" onClick={() => removeImage(i)}>×</button></div>))}
        {imgs.length < MAX_VIEWS && <PhotoButton className="sc-view add" label="Add a view" onPicked={(b) => setImgs([...imgs, withPreview(b)])}>＋<small>Add view</small></PhotoButton>}
      </div>

      <label className="sc-lab">Product name <Tag k="title" /></label>
      <input className={`st-input ${flag('Product name')}`} value={f.title} onChange={(e) => { touch('title'); setF({ ...f, title: e.target.value }); }} />
      <label className="sc-lab">Description <Tag k="description" /></label>
      <textarea className={`st-input ${flag('Description')}`} rows={5} value={f.description} onChange={(e) => { touch('description'); setF({ ...f, description: e.target.value }); }} placeholder="What it is, what is included, and anything a buyer should know" />
      <div className="st-row2">
        <div><label className="sc-lab">Weight (kg) <Tag k="weight" /></label>
          <input className={`st-input ${flag('Weight')}`} inputMode="decimal" value={f.weight} placeholder="e.g. 0.5" onChange={(e) => { touch('weight'); setF({ ...f, weight: e.target.value }); }} />
          <small className="muted">Weight with packaging. Used to price delivery to other countries.</small></div>
        <div><label className="sc-lab">Category <Tag k="category" /></label>
          <select className={`st-input ${flag('Category')}`} value={f.category_id} onChange={(e) => { touch('category'); setF({ ...f, category_id: e.target.value }); }}>
            <option value="">Choose a category</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      </div>
      <label className="sc-lab">Packed size in cm (length × width × height)</label>
      <div className="st-row3">
        <input className={`st-input ${flag('Packed size')}`} inputMode="decimal" placeholder="Length" aria-label="Length in cm" value={f.length} onChange={(e) => setF({ ...f, length: e.target.value })} />
        <input className={`st-input ${flag('Packed size')}`} inputMode="decimal" placeholder="Width" aria-label="Width in cm" value={f.width} onChange={(e) => setF({ ...f, width: e.target.value })} />
        <input className={`st-input ${flag('Packed size')}`} inputMode="decimal" placeholder="Height" aria-label="Height in cm" value={f.height} onChange={(e) => setF({ ...f, height: e.target.value })} />
      </div>
      <small className="muted">The size of the product in its packaging. Ebenoba Rider is only offered for items that fit in a 55 × 45 × 45 cm box and weigh little enough for a rider. Larger items go by courier.</small>
      {brands.length > 0 && <><label className="sc-lab">Brand (optional) <Tag k="brand" /></label>
        <select className="st-input" value={f.brand_id} onChange={(e) => setF({ ...f, brand_id: e.target.value })}><option value="">No brand</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <small className="muted">Brand missing? Ask Ebenoba GH to add it.</small></>}

      <div className="st-row2">
        <div><label className="sc-lab">Price (GH₵)</label><input className={`st-input ${flag('Price')}`} inputMode="decimal" value={f.price} placeholder={smart ? 'The selling price' : ''} onChange={(e) => setF({ ...f, price: e.target.value })} /></div>
        <div><label className="sc-lab">Sale price (optional)</label><input className="st-input" inputMode="decimal" value={f.sale_price} placeholder="Discount price" onChange={(e) => setF({ ...f, sale_price: e.target.value })} /></div>
      </div>
      {f.sale_price.trim() !== '' && <>
        <div className="st-filters" style={{ marginTop: 10 }}>
          {SALE_LENGTHS.map(([n, d]) => { const on = f.sale_days === d || (f.sale_days === undefined && !id && d === null); return <button type="button" key={n} className={`st-chip ${on ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setF({ ...f, sale_days: d })}>{n}</button>; })}
        </div>
        <small className="muted">Sale discounts are paid for by the seller. Customers who liked this item get a notification.{id && f.sale_days === undefined ? ' Current sale dates are kept unless another length is chosen.' : ''}</small></>}

      <label className="sc-lab">Options and stock</label>
      <small className="muted">One option is enough (“Default”). Add more for sizes or colours.</small>
      {variants.map((v, i) => (
        <div key={i} className="sc-var">
          <input className="st-input" style={{ flex: 2 }} placeholder="Option (e.g. Black, XL)" value={v.label} onChange={(e) => setVar(i, { label: e.target.value })} />
          <input className={`st-input ${smart && v.stock.trim() === '' ? 'sc-flag' : ''}`} style={{ flex: 1 }} inputMode="numeric" placeholder="Stock" value={v.stock} onChange={(e) => setVar(i, { stock: e.target.value })} />
          <input className="st-input" style={{ flex: 1 }} inputMode="decimal" placeholder="Price*" value={v.price} onChange={(e) => setVar(i, { price: e.target.value })} />
          {variants.length > 1 && <button type="button" className="sc-x" aria-label="Remove option" onClick={() => removeVar(i)}>🗑</button>}
        </div>))}
      <small className="muted">*Only fill “Price” if this option costs differently; a custom price replaces the sale price.</small><br />
      <button type="button" className="sc-linkbtn" onClick={() => setVariants([...variants, { label: '', stock: '0', price: '' }])}>+ Add another option</button>

      <label className="sc-lab">Specifications (shown on the product page) <Tag k="specs" /></label>
      {specs.map((sp, i) => (
        <div key={i} className="sc-var">
          <input className="st-input" placeholder="e.g. Capacity" value={sp.name} onChange={(e) => { touch('specs'); setSpecs(specs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))); }} />
          <input className="st-input" placeholder="e.g. 1.5 L" value={sp.value} onChange={(e) => { touch('specs'); setSpecs(specs.map((x, k) => (k === i ? { ...x, value: e.target.value } : x))); }} />
          <button type="button" className="sc-x" aria-label="Remove detail" onClick={() => setSpecs(specs.filter((_, k) => k !== i))}>🗑</button>
        </div>))}
      {specs.length < 12 && <button type="button" className="sc-linkbtn" onClick={() => setSpecs([...specs, { name: '', value: '' }])}>+ Add a detail</button>}

      <label className="sc-lab">Visibility</label>
      <div className="st-filters">{[['active', 'Live'], ['draft', 'Hidden'], ['archived', 'Archived']].map(([k, n]) => <button type="button" key={k} className={`st-chip ${f.status === k ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setF({ ...f, status: k })}>{n}</button>)}</div>
      <label className="sc-check"><input type="checkbox" checked={f.is_returnable} onChange={(e) => setF({ ...f, is_returnable: e.target.checked })} /><span><b>Customers can return this item</b><br /><small className="muted">Turn off for items like underwear or perishables.</small></span></label>

      {smart && <label className="sc-check sc-review"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /><b>I have checked every detail above. It is correct.</b></label>}
      {blocked && <p className="muted" style={{ fontSize: 13 }}>Still needed to publish: <b>{need.join(', ')}</b>. Or set Visibility to Hidden to save it as a draft.</p>}
      {err && <div className="st-note err">{err}</div>}
      <div className="sc-actions" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy || blocked} onClick={save}>{busy ? 'Saving…' : id ? 'Save changes' : f.status === 'active' ? 'Publish product' : 'Save as hidden'}</button>
        <button className="btn ghost" disabled={busy} onClick={() => router.push('/seller/products')}>Cancel</button>
        {id && <button className="btn soft" disabled={busy} onClick={() => router.push(`/seller/products/new?clone=${id}`)}>Duplicate</button>}
      </div>
    </div>
  );
}
