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
