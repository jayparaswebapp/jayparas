/**
 * Indian states / UTs for party state and place of supply. GST split depends
 * on this: same state as us → CGST + SGST, any other → IGST. Keep
 * normalizeState() in step with public._norm_state() in the database.
 */
export const INDIAN_STATES = [
  'Gujarat',
  'Maharashtra',
  'Rajasthan',
  'Madhya Pradesh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

const ALIASES: Record<string, string> = {
  gujrat: 'gujarat',
  gujaratstate: 'gujarat',
  gj: 'gujarat',
  valsad: 'gujarat',
  vapi: 'gujarat',
  surat: 'gujarat',
  maharastra: 'maharashtra',
  maharashtr: 'maharashtra',
  mh: 'maharashtra',
  mumbai: 'maharashtra',
  rajsthan: 'rajasthan',
  rj: 'rajasthan',
  mp: 'madhyapradesh',
  dadranagarhaveli: 'dadranagarhavelianddamananddiu',
  dnhdd: 'dadranagarhavelianddamananddiu',
  silvassa: 'dadranagarhavelianddamananddiu',
  daman: 'dadranagarhavelianddamananddiu',
};

/** Spelling-proof key for comparing states; null when blank. */
export function normalizeState(s: string | null | undefined): string | null {
  const k = (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!k) return null;
  return ALIASES[k] ?? k;
}

/** Standard name for a typed state, or the text as-is if not recognised. */
export function canonicalState(s: string | null | undefined): string {
  const key = normalizeState(s);
  if (!key) return '';
  return INDIAN_STATES.find((x) => normalizeState(x) === key) ?? (s ?? '').trim();
}

/** GST state codes (first two digits of a GSTIN), used by the e-way bill. */
export const GST_STATE_CODES: Record<string, number> = {
  'Jammu and Kashmir': 1,
  'Himachal Pradesh': 2,
  Punjab: 3,
  Chandigarh: 4,
  Uttarakhand: 5,
  Haryana: 6,
  Delhi: 7,
  Rajasthan: 8,
  'Uttar Pradesh': 9,
  Bihar: 10,
  Sikkim: 11,
  'Arunachal Pradesh': 12,
  Nagaland: 13,
  Manipur: 14,
  Mizoram: 15,
  Tripura: 16,
  Meghalaya: 17,
  Assam: 18,
  'West Bengal': 19,
  Jharkhand: 20,
  Odisha: 21,
  Chhattisgarh: 22,
  'Madhya Pradesh': 23,
  Gujarat: 24,
  'Dadra and Nagar Haveli and Daman and Diu': 26,
  Maharashtra: 27,
  Karnataka: 29,
  Goa: 30,
  Lakshadweep: 31,
  Kerala: 32,
  'Tamil Nadu': 33,
  Puducherry: 34,
  'Andaman and Nicobar Islands': 35,
  Telangana: 36,
  'Andhra Pradesh': 37,
  Ladakh: 38,
};

/** GST state code for a typed state name (spelling-proof); null if unknown. */
export function gstStateCode(s: string | null | undefined): number | null {
  const name = canonicalState(s);
  return name ? (GST_STATE_CODES[name] ?? null) : null;
}
