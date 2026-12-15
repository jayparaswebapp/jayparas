import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/users/current';
import { getServerLocale } from '@/lib/format/locale';
import type { Locale } from '@/lib/i18n/config';
import { PageHeader } from '@/components/page-header';
import type { KitePricing } from '@/lib/billing/kite-pricing';
import type { CustomerOption, SkuOption } from '@/app/(app)/billing/invoices/invoice-form';
import { loadOrderFormData, ORDER_ROLES } from '@/lib/orders/load';
import { notFound, redirect } from 'next/navigation';
import { OrderPad, type PadInitialOrder } from './order-pad';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f-]{36}$/i;

export default async function OrderPadPage({ searchParams }: { searchParams: { order?: string } }) {
  await requireRole(ORDER_ROLES);
  const locale = getServerLocale();
  const supabase = createClient();
  const [data, { data: cs }] = await Promise.all([
    loadOrderFormData(supabase),
    supabase.from('kite_companies').select('id, name').is('deleted_at', null),
  ]);
  const companyNames: Record<string, string> = {};
  for (const c of (cs ?? []) as { id: string; name: string }[]) companyNames[c.id] = c.name;

  // ?order=<id>: edit that order on the pad (until it is billed).
  let initial: PadInitialOrder | undefined;
  let orderNumber: string | undefined;
  if (searchParams.order) {
    if (!UUID_RE.test(searchParams.order)) notFound();
    const { data: o } = await supabase
      .from('orders')
      .select('id, order_number, status, business_line, customer_id, notes')
      .eq('id', searchParams.order)
      .is('deleted_at', null)
      .maybeSingle();
    if (!o) notFound();
    const { data: ls } = await supabase
      .from('order_lines')
      .select('sku_id, qty_ordered, qty_billed, qty_moved, rate, discount_pct, gst_pct, hsn_code')
      .eq('order_id', o.id);
    const rows = (ls ?? []) as {
      sku_id: string | null;
      qty_ordered: number;
      qty_billed: number;
      qty_moved: number;
      rate: number;
      discount_pct: number;
      gst_pct: number;
      hsn_code: string | null;
    }[];
    const editable =
      o.business_line === 'kite' &&
      ['new', 'packing', 'ready'].includes(o.status) &&
      rows.every((l) => Number(l.qty_billed) === 0 && Number(l.qty_moved) === 0);
    if (!editable) redirect(`/orders/${o.id}`);
    const lines: PadInitialOrder['lines'] = {};
    for (const l of rows) {
      if (!l.sku_id) continue;
      const prev = lines[l.sku_id];
      lines[l.sku_id] = {
        qty: (prev?.qty ?? 0) + Number(l.qty_ordered),
        rate: Number(l.rate),
        discount_pct: Number(l.discount_pct),
        gst_pct: Number(l.gst_pct),
        hsn_code: l.hsn_code ?? '',
      };
    }
    initial = { id: o.id, customer_id: o.customer_id, notes: o.notes ?? '', lines };
    orderNumber = o.order_number;
  }

  return (
    <OrderPadView
      customers={data.customers}
      skus={data.skus.filter((s) => s.business_line === 'kite')}
      kitePricing={data.kitePricing}
      companyNames={companyNames}
      initial={initial}
      orderNumber={orderNumber}
      locale={locale}
    />
  );
}

function OrderPadView({
  customers,
  skus,
  kitePricing,
  companyNames,
  initial,
  orderNumber,
  locale,
}: {
  customers: CustomerOption[];
  skus: SkuOption[];
  kitePricing: KitePricing;
  companyNames: Record<string, string>;
  initial?: PadInitialOrder;
  orderNumber?: string;
  locale: Locale;
}) {
  const t = useTranslations('orders.pad');
  return (
    <>
      <PageHeader
        title={initial ? t('editTitle', { order: orderNumber ?? '' }) : t('title')}
        subtitle={initial ? t('editIntro') : t('intro')}
      />
      <OrderPad
        customers={customers}
        skus={skus}
        kitePricing={kitePricing}
        companyNames={companyNames}
        initial={initial}
        locale={locale}
      />
    </>
  );
}
