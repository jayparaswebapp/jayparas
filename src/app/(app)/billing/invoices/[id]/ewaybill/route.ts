// E-way bill upload file for one bill.  GET /billing/invoices/[id]/ewaybill
// Upload it at ewaybillgst.gov.in → e-Waybill → Generate Bulk.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/users/current';
import { buildEwbJson, checkEwb } from '@/lib/billing/ewaybill';
import { loadEwbData } from '@/lib/billing/ewaybill-load';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  await requireRole(['super_admin', 'supervisor']);
  const d = await loadEwbData(createClient(), params.id);
  if (!d || d.business_line !== 'kite' || d.status !== 'issued') {
    return new NextResponse('Not available for this bill', { status: 404 });
  }
  const problems = checkEwb(d.inv, d.lines, d.seller, d.buyer);
  if (problems.length > 0) {
    return new NextResponse(`Fix these first: ${problems.join(', ')}`, { status: 400 });
  }
  const json = buildEwbJson(d.inv, d.lines, d.seller, d.buyer);
  const name = `EWB_${(d.inv.invoice_number ?? d.id).replace(/[^A-Za-z0-9-]/g, '_')}.json`;
  return new NextResponse(JSON.stringify(json, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
    },
  });
}
