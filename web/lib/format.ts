export const ghs = (n: number | null | undefined) =>
  'GH₵' + Number(n ?? 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('en-GH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

// Same wording as the app, so an order reads the same on both.
export const STATUS_LABEL: Record<string, string> = {
  new: 'Waiting for payment', paid: 'Paid', processing: 'Being prepared', ready: 'Waiting to be shipped', assigned: 'Rider assigned',
  dispatched: 'Shipped', in_transit: 'On its way', awaiting_pickup: 'Waiting to be picked up', delivered: 'Delivered',
  completed: 'Completed', cancelled: 'Cancelled', returned: 'Returned', refunded: 'Refunded',
  awaiting_payment: 'Waiting for payment', expired: 'Expired',
};
export const TIMELINE = ['paid', 'processing', 'ready', 'assigned', 'dispatched', 'in_transit', 'delivered'] as const;

export const REGIONS = ['Greater Accra', 'Ashanti', 'Western', 'Central', 'Eastern', 'Volta', 'Northern', 'Upper East', 'Upper West', 'Bono', 'Bono East', 'Ahafo', 'Oti', 'Savannah', 'North East', 'Western North'];

// 0244123456 / +233244123456 / 233244123456 -> +233244123456, or null
export function toE164Gh(raw: string | null | undefined): string | null {
  const d = String(raw ?? '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (/^0\d{9}$/.test(d)) return '+233' + d.slice(1);
  if (/^233\d{9}$/.test(d)) return '+' + d;
  return null;
}
export const toLocalGh = (e164: string | null | undefined) => (e164 ?? '').replace(/^\+233/, '0');

// Safe text for a PostgREST "or" filter
export const searchTerm = (q: string) => q.trim().replace(/[%,()*\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
