import type { SupabaseClient } from '@supabase/supabase-js';
import type { EwbInvoice, EwbLine, EwbParty } from './ewaybill';

type Snap = Record<string, string | null> | null;

export interface EwbData {
  id: string;
  status: string;
  business_line: string;
  inv: EwbInvoice;
  lines: EwbLine[];
  seller: EwbParty;
  buyer: EwbParty;
  ewb_no: string | null;
  ewb_date: string | null;
}

const pick = (...vals: (string | null | undefined)[]) =>
  vals.find((v) => v !== null && v !== undefined && String(v).trim() !== '') ?? null;

/**
 * Bill + parties for the e-way bill. Seller from the bill's snapshot; buyer
 * from the party as it is now (so an address / PIN added later is used),
 * falling back to the bill's snapshot. Buyer state = the bill's place of
 * supply (what the GST split was based on).
 */
export async function loadEwbData(supabase: SupabaseClient, id: string): Promise<EwbData | null> {
  const { data: i } = await supabase
    .from('invoices')
    .select(
      'id, status, business_line, invoice_number, invoice_date, customer_id, place_of_supply, intra_state, taxable_total, cgst_total, sgst_total, igst_total, packing_charges, delivery_charges, round_off, grand_total, customer_snapshot, seller_snapshot, trans_mode, vehicle_no, transporter_name, transporter_id, trans_doc_no, trans_doc_date, trans_distance_km, ewb_no, ewb_date',
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (!i) return null;

  const [{ data: ls }, { data: c }, { data: co }] = await Promise.all([
    supabase
      .from('invoice_lines')
      .select('description, hsn_code, qty, uom, gst_pct, line_subtotal')
      .eq('invoice_id', id)
      .order('line_no', { ascending: true }),
    i.customer_id
      ? supabase
          .from('billing_customers')
          .select(
            'full_name, business_name, gstin, address_line1, address_line2, city, state, pincode',
          )
          .eq('id', i.customer_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    i.seller_snapshot
      ? Promise.resolve({ data: null })
      : supabase
          .from('company_info')
          .select('legal_name, gstin, address_line1, address_line2, city, state, pincode')
          .maybeSingle(),
  ]);

  const ss = (i.seller_snapshot as Snap) ?? (co as Snap) ?? {};
  const cs = (i.customer_snapshot as Snap) ?? {};
  const live = (c as Snap) ?? {};

  const seller: EwbParty = {
    name: pick(ss?.legal_name) ?? '',
    gstin: pick(ss?.gstin)?.toUpperCase() ?? null,
    address1: pick(ss?.address_line1),
    address2: pick(ss?.address_line2),
    city: pick(ss?.city),
    state: pick(ss?.state),
    pincode: pick(ss?.pincode),
  };
  const buyer: EwbParty = {
    name: pick(live?.business_name, cs?.business_name, live?.full_name, cs?.full_name) ?? '',
    gstin: pick(live?.gstin, cs?.gstin)?.toUpperCase() ?? null,
    address1: pick(live?.address_line1, cs?.address_line1),
    address2: pick(live?.address_line2, cs?.address_line2),
    city: pick(live?.city, cs?.city),
    state: pick(i.place_of_supply, live?.state, cs?.state),
    pincode: pick(live?.pincode, cs?.pincode),
  };

  return {
    id: i.id,
    status: i.status,
    business_line: i.business_line,
    inv: {
      invoice_number: i.invoice_number,
      invoice_date: i.invoice_date,
      intra_state: i.intra_state,
      taxable_total: Number(i.taxable_total),
      cgst_total: Number(i.cgst_total),
      sgst_total: Number(i.sgst_total),
      igst_total: Number(i.igst_total),
      packing_charges: Number(i.packing_charges ?? 0),
      delivery_charges: Number(i.delivery_charges ?? 0),
      round_off: Number(i.round_off ?? 0),
      grand_total: Number(i.grand_total),
      trans_mode: Number(i.trans_mode ?? 1),
      vehicle_no: i.vehicle_no,
      transporter_name: i.transporter_name,
      transporter_id: i.transporter_id,
      trans_doc_no: i.trans_doc_no,
      trans_doc_date: i.trans_doc_date,
      trans_distance_km: i.trans_distance_km,
    },
    lines: ((ls ?? []) as EwbLine[]).map((l) => ({
      ...l,
      qty: Number(l.qty),
      gst_pct: Number(l.gst_pct),
      line_subtotal: Number(l.line_subtotal),
    })),
    seller,
    buyer,
    ewb_no: i.ewb_no,
    ewb_date: i.ewb_date,
  };
}
