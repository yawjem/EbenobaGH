// Delivery address helpers shared by checkout, the account page and the rider page.
export type Addr = {
  region?: string | null; city?: string | null; town?: string | null; street?: string | null;
  address_line1?: string | null; address_line2?: string | null; landmark?: string | null; digital_address?: string | null;
  lat?: number | null; lng?: number | null; country_code?: string | null;
};

// Where the map opens before a pin is placed: the regional capital (or a known city when it matches).
const REGION: Record<string, [number, number]> = {
  'Greater Accra': [5.6037, -0.1870], 'Ashanti': [6.6885, -1.6244], 'Western': [4.8975, -1.7603], 'Central': [5.1053, -1.2466],
  'Eastern': [6.0941, -0.2591], 'Volta': [6.6008, 0.4713], 'Northern': [9.4034, -0.8424], 'Upper East': [10.7856, -0.8514],
  'Upper West': [10.0601, -2.5099], 'Bono': [7.3349, -2.3123], 'Bono East': [7.5900, -1.9300], 'Ahafo': [6.9800, -2.3800],
  'Oti': [7.9000, 0.2000], 'Savannah': [9.0800, -1.8200], 'North East': [10.5200, -0.3700], 'Western North': [6.2000, -2.4900],
};
const CITY: Record<string, [number, number]> = {
  accra: [5.6037, -0.1870], tema: [5.6698, -0.0166], kumasi: [6.6885, -1.6244], tamale: [9.4034, -0.8424], takoradi: [4.8975, -1.7603],
  'cape coast': [5.1053, -1.2466], sunyani: [7.3349, -2.3123], ho: [6.6008, 0.4713], koforidua: [6.0941, -0.2591], bolgatanga: [10.7856, -0.8514],
  wa: [10.0601, -2.5099], techiman: [7.5900, -1.9300], obuasi: [6.2000, -1.6700], madina: [5.6680, -0.1650], kasoa: [5.5340, -0.4170],
  spintex: [5.6350, -0.1000], tarkwa: [5.3000, -1.9900], winneba: [5.3500, -0.6300], nkawkaw: [6.5500, -0.7700], hohoe: [7.1500, 0.4700],
};
export function startPoint(region?: string | null, city?: string | null): [number, number] {
  const c = (city ?? '').trim().toLowerCase();
  return CITY[c] ?? (region && REGION[region]) ?? [7.9465, -1.0232];   // centre of Ghana
}

const clean = (v?: string | null) => (v ?? '').trim();
/** One readable line, most specific first. Works for old addresses too (street + landmark only). */
export function addressLine(a: Addr, withCountry?: string | null): string {
  return [a.address_line1, a.street, a.town, a.city, a.region, withCountry].map(clean).filter(Boolean)
    .concat(a.address_line1 ? [] : [clean(a.landmark)].filter(Boolean)).join(', ');
}
export const hasPin = (a: Addr) => typeof a.lat === 'number' && typeof a.lng === 'number';
export const mapLink = (a: Addr) => hasPin(a)
  ? `https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}&travelmode=driving`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean(a.digital_address) || addressLine(a))}`;
