// Packing slip data comes from the database function packing_slip(); this file only formats it. The slip is read-only everywhere.
export type Slip = {
  package_id: string; order_number: string; package_index: number; package_count: number; placed_at: string; status: string;
  fulfilled_by: string; shop_phone?: string | null; shop_city?: string | null;
  deliver_to: { recipient_name?: string; phone?: string; region?: string; city?: string; town?: string; street?: string; address_line1?: string; address_line2?: string; landmark?: string; digital_address?: string; country_code?: string; has_pin?: boolean };
  delivery: { method?: string; speed?: string | null; courier_name?: string | null; eta_from?: string | null; eta_to?: string | null };
  items: { title: string; variant?: string | null; sku?: string | null; qty: number }[];
  item_count: number; open_flag: boolean;
};

/** What the QR code on the slip opens. Opening it requires signing in; what it shows depends on who is signed in. */
export const scanUrl = (packageId: string) => `https://shopebenoba.com/scan/${packageId}`;

const c = (v?: string | null) => (v ?? '').trim();
/** The address as separate printed lines, most specific first. */
export function slipAddressLines(d: Slip['deliver_to']): string[] {
  return [
    c(d.address_line1),
    [c(d.street), c(d.town)].filter(Boolean).join(', '),
    [c(d.city), c(d.region)].filter(Boolean).join(', '),
    c(d.address_line2) || c(d.landmark) ? `Landmark: ${c(d.address_line2) || c(d.landmark)}` : '',
    c(d.digital_address) ? `Ghana Post: ${c(d.digital_address)}` : '',
  ].filter(Boolean);
}
const day = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short' });
export function slipEta(d: Slip['delivery']): string {
  if (!d.eta_from) return '';
  return !d.eta_to || d.eta_to === d.eta_from ? day(d.eta_from) : `${day(d.eta_from)} – ${day(d.eta_to)}`;
}
export const slipDate = (iso: string) => new Date(iso).toLocaleDateString('en-GH', { day: 'numeric', month: 'short', year: 'numeric' });

import { qrSvg } from './qr';
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m] as string));
/** The same slip as printable HTML (used by Print and Save-as-PDF in the app). */
export function slipHtml(s: Slip): string {
  const d = s.deliver_to; const eta = slipEta(s.delivery);
  const rows = s.items.map((it) => `<tr><td>&#9744;</td><td><b>${esc(it.title)}</b>${it.variant ? `<div class="sm">${esc(it.variant)}</div>` : ''}</td><td>${esc(it.sku ?? '—')}</td><td style="text-align:right"><b>${esc(it.qty)}</b></td></tr>`).join('');
  return `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  @page { margin: 10mm; } body { font-family: Arial, Helvetica, sans-serif; color:#111; margin:0; padding:0 }
  .slip { border:2px solid #111; border-radius:6px; padding:18px 20px }
  .top { display:flex; justify-content:space-between; font-weight:800; font-size:13px; letter-spacing:.08em }
  .l { font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:#555; margin-top:12px }
  .order { font-size:42px; line-height:1.1; font-weight:900; padding-bottom:12px; border-bottom:2px dashed #111; word-break:break-all }
  .row { display:flex; justify-content:space-between; gap:16px } .big { font-size:20px; font-weight:800 } .sm { font-size:12px; color:#444; margin-top:2px }
  .box { border:1.5px solid #111; border-radius:6px; padding:10px 14px 12px; margin-top:14px } .ln { font-size:15px; margin-top:2px }
  table { width:100%; border-collapse:collapse; margin-top:16px; font-size:14px } th { text-align:left; font-size:11px; text-transform:uppercase; border-bottom:2px solid #111; padding:4px 6px }
  td { padding:8px 6px; border-bottom:1px solid #bbb; vertical-align:top } .tot { text-align:right; font-weight:800; margin-top:8px }
  .foot { margin-top:14px; font-size:11px; color:#444; text-align:center; border-top:1px solid #ccc; padding-top:8px }
  </style></head><body><div class="slip">
  <div class="top"><span>PACKING SLIP</span><span>Package ${esc(s.package_index)} of ${esc(s.package_count)}</span></div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:14px;border-bottom:2px dashed #111;padding-bottom:12px"><div style="flex:1;min-width:0"><div class="l">Order number</div><div class="order" style="border:0;padding:0">${esc(s.order_number)}</div></div>
  <div style="text-align:center;margin-top:10px"><div style="width:92px;height:92px">${qrSvg(scanUrl(s.package_id))}</div><div style="font-size:9px;color:#444;margin-top:2px">Scan to open order</div></div></div>
  <div class="row"><div><div class="l">Fulfilled by</div><div class="big">${esc(s.fulfilled_by)}</div>${s.shop_phone || s.shop_city ? `<div class="sm">${esc([s.shop_city, s.shop_phone].filter(Boolean).join(' · '))}</div>` : ''}</div>
  <div style="text-align:right"><div class="l">Order date</div><div class="big">${esc(slipDate(s.placed_at))}</div></div></div>
  <div class="box"><div class="l" style="margin-top:0">Deliver to</div><div class="big">${esc(d.recipient_name)}</div>${d.phone ? `<div class="big">${esc(d.phone)}</div>` : ''}${slipAddressLines(d).map((l) => `<div class="ln">${esc(l)}</div>`).join('')}</div>
  <div class="row"><div><div class="l">Delivery</div><div class="ln">${esc([s.delivery.method, s.delivery.speed].filter(Boolean).join(' · ') + (s.delivery.courier_name ? ' · ' + s.delivery.courier_name : ''))}</div></div>${eta ? `<div style="text-align:right"><div class="l">Expected</div><div class="ln">${esc(eta)}</div></div>` : ''}</div>
  <table><thead><tr><th style="width:28px"></th><th>Item</th><th>SKU</th><th style="width:50px;text-align:right">Qty</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="tot">Total items: ${esc(s.item_count)}</div>
  <div class="foot">Ebenoba GH · shopebenoba.com · Handle with care. Do not open until delivered.</div>
  </div></body></html>`;
}
