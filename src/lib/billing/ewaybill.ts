/**
 * E-way bill upload file (NIC "bulk generation" JSON, version 1.0.1118) built
 * from an issued kite bill. Upload it at ewaybillgst.gov.in → e-Waybill →
 * Generate Bulk. One bill = one entry in billLists.
 *
 * Nothing here talks to the portal and no portal password is used.
 */
import { gstStateCode } from './states';

export const EWB_LIMIT = 50000;

export const TRANS_MODES = [1, 2, 3, 4] as const; // Road, Rail, Air, Ship
export type TransMode = (typeof TRANS_MODES)[number];

export interface EwbParty {
  name: string;
  gstin: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
}

export interface EwbInvoice {
  invoice_number: string | null;
  invoice_date: string; // yyyy-mm-dd
  intra_state: boolean | null;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  packing_charges: number;
  delivery_charges: number;
  round_off: number;
  grand_total: number;
  trans_mode: number;
  vehicle_no: string | null;
  transporter_name: string | null;
  transporter_id: string | null;
  trans_doc_no: string | null;
  trans_doc_date: string | null;
  trans_distance_km: number | null;
}

export interface EwbLine {
  description: string;
  hsn_code: string | null;
  qty: number;
  uom: string;
  gst_pct: number;
  line_subtotal: number; // taxable value
}

/** Problems that would make the portal reject the file (message keys). */
export type EwbProblem =
  | 'sellerGstin'
  | 'sellerPincode'
  | 'sellerState'
  | 'buyerPincode'
  | 'buyerState'
  | 'buyerGstinState'
  | 'hsn'
  | 'distance'
  | 'vehicleOrTransporter'
  | 'transDoc'
  | 'notNumbered';

const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{13}$/;

function n2(v: number): number {
  return Math.round(Number(v) * 100) / 100;
}
function pin(v: string | null): number | null {
  const d = (v ?? '').replace(/\D/g, '');
  return d.length === 6 ? Number(d) : null;
}
function ddmmyyyy(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
}
function cut(s: string | null | undefined, max: number): string {
  return (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
/** NIC unit codes for the units we use. */
function qtyUnit(uom: string): string {
  const u = uom.trim().toUpperCase();
  if (['PCS', 'PC', 'PIECE', 'PIECES', 'NOS', 'NO'].includes(u)) return 'PCS';
  if (['BOX', 'BOXES'].includes(u)) return 'BOX';
  if (['DOZ', 'DOZEN'].includes(u)) return 'DOZ';
  if (['PAC', 'PACK', 'PKT', 'PACKET'].includes(u)) return 'PAC';
  if (['KG', 'KGS'].includes(u)) return 'KGS';
  return 'OTH';
}

export function checkEwb(
  inv: EwbInvoice,
  lines: EwbLine[],
  seller: EwbParty,
  buyer: EwbParty,
): EwbProblem[] {
  const p: EwbProblem[] = [];
  if (!inv.invoice_number) p.push('notNumbered');
  if (!seller.gstin || !GSTIN_RE.test(seller.gstin)) p.push('sellerGstin');
  if (!pin(seller.pincode)) p.push('sellerPincode');
  if (!gstStateCode(seller.state)) p.push('sellerState');
  if (!pin(buyer.pincode)) p.push('buyerPincode');
  if (!gstStateCode(buyer.state)) p.push('buyerState');
  if (
    buyer.gstin &&
    GSTIN_RE.test(buyer.gstin) &&
    gstStateCode(buyer.state) &&
    Number(buyer.gstin.slice(0, 2)) !== gstStateCode(buyer.state)
  ) {
    p.push('buyerGstinState');
  }
  if (lines.some((l) => !/^\d{4,8}$/.test((l.hsn_code ?? '').trim()))) p.push('hsn');
  if (!inv.trans_distance_km || inv.trans_distance_km < 1) p.push('distance');
  if (inv.trans_mode === 1) {
    if (!inv.vehicle_no && !inv.transporter_id) p.push('vehicleOrTransporter');
  } else if (!inv.trans_doc_no || !inv.trans_doc_date) {
    p.push('transDoc');
  }
  return p;
}

export function buildEwbJson(
  inv: EwbInvoice,
  lines: EwbLine[],
  seller: EwbParty,
  buyer: EwbParty,
): Record<string, unknown> {
  const fromState = gstStateCode(seller.state) ?? 0;
  const toState = gstStateCode(buyer.state) ?? 0;
  const intra = inv.intra_state ?? fromState === toState;
  const taxable = n2(inv.taxable_total);
  const tax = n2(inv.cgst_total + inv.sgst_total + inv.igst_total);
  const extras = n2(Number(inv.packing_charges) + Number(inv.delivery_charges));
  // The portal rejects taxable + tax + other > invoice value, so a negative
  // round-off is absorbed by using the unrounded total.
  const other = n2(extras + Math.max(0, Number(inv.round_off)));
  const totInv = n2(Math.max(Number(inv.grand_total), taxable + tax + other));
  const road = inv.trans_mode === 1;
  const buyerGstin = buyer.gstin && GSTIN_RE.test(buyer.gstin) ? buyer.gstin : 'URP';

  return {
    version: '1.0.1118',
    billLists: [
      {
        userGstin: seller.gstin,
        supplyType: 'O',
        subSupplyType: 1,
        subSupplyDesc: '',
        docType: 'INV',
        docNo: cut(inv.invoice_number, 16),
        docDate: ddmmyyyy(inv.invoice_date),
        transType: 1,
        fromGstin: seller.gstin,
        fromTrdName: cut(seller.name, 100),
        fromAddr1: cut(seller.address1, 120),
        fromAddr2: cut(seller.address2, 120),
        fromPlace: cut(seller.city, 50),
        fromPincode: pin(seller.pincode),
        fromStateCode: fromState,
        actualFromStateCode: fromState,
        toGstin: buyerGstin,
        toTrdName: cut(buyer.name, 100),
        toAddr1: cut(buyer.address1, 120),
        toAddr2: cut(buyer.address2, 120),
        toPlace: cut(buyer.city, 50),
        toPincode: pin(buyer.pincode),
        toStateCode: buyerGstin === 'URP' ? toState : Number(buyerGstin.slice(0, 2)),
        actualToStateCode: toState,
        totalValue: taxable,
        cgstValue: n2(inv.cgst_total),
        sgstValue: n2(inv.sgst_total),
        igstValue: n2(inv.igst_total),
        cessValue: 0,
        TotNonAdvolVal: 0,
        OthValue: other,
        totInvValue: totInv,
        transMode: inv.trans_mode,
        transDistance: inv.trans_distance_km ?? 0,
        transporterName: cut(inv.transporter_name, 100),
        transporterId: cut(inv.transporter_id, 15),
        transDocNo: road ? cut(inv.trans_doc_no, 15) : cut(inv.trans_doc_no, 15),
        transDocDate: inv.trans_doc_no ? ddmmyyyy(inv.trans_doc_date) : '',
        vehicleNo: road ? (inv.vehicle_no ?? '') : '',
        vehicleType: road ? 'R' : '',
        mainHsnCode: Number((lines[0]?.hsn_code ?? '').trim()) || 0,
        itemList: lines.map((l, i) => ({
          itemNo: i + 1,
          productName: cut(l.description, 100),
          productDesc: cut(l.description, 100),
          hsnCode: Number((l.hsn_code ?? '').trim()) || 0,
          quantity: Number(l.qty),
          qtyUnit: qtyUnit(l.uom),
          taxableAmount: n2(l.line_subtotal),
          sgstRate: intra ? Number(l.gst_pct) / 2 : 0,
          cgstRate: intra ? Number(l.gst_pct) / 2 : 0,
          igstRate: intra ? 0 : Number(l.gst_pct),
          cessRate: 0,
          cessNonAdvol: 0,
        })),
      },
    ],
  };
}
