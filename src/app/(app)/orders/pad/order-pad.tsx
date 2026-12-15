'use client';

import { useEffect, useMemo, useState } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ServerError, SubmitButton } from '@/components/form-status';
import { formatRupees } from '@/lib/format/locale-shared';
import type { Locale } from '@/lib/i18n/config';
import type { ActionResult } from '@/lib/rpc/action-result';
import { kiteDiscountFor, type KitePricing } from '@/lib/billing/kite-pricing';
import type { CustomerOption, SkuOption } from '@/app/(app)/billing/invoices/invoice-form';
import { parseKiteName } from '@/lib/orders/order-pad';
import { buildKiteSheet, type SheetBlock } from '@/lib/orders/kite-sheet';
import { saveOrderAction } from '../actions';
import { PartyPicker } from '@/components/party-picker';

type Mode = 'pcs' | 'box';

function num(s: string | undefined): number {
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Kite order pad laid out like the paper A4 "Kitethread Order Form":
 * the main 900 Mtr / 250 Gms / 500 Gms grid, the Name list beside it and
 * the smaller blocks below. Fits the page width — no sideways scrolling.
 * Each box is linked to its product; a product in two boxes shares one qty.
 * Everything else is listed after the sheet by company (Kite, Ready, Firki…).
 */
/** An order being edited: its party, notes and lines as booked. */
export interface PadInitialOrder {
  id: string;
  customer_id: string;
  notes: string;
  lines: Record<
    string,
    { qty: number; rate: number; discount_pct: number; gst_pct: number; hsn_code: string }
  >;
}

export function OrderPad({
  customers,
  skus,
  kitePricing,
  companyNames,
  initial,
  locale,
}: {
  customers: CustomerOption[];
  skus: SkuOption[];
  kitePricing: KitePricing;
  /** kite company id → name. */
  companyNames: Record<string, string>;
  /** Editing an existing order (quantities filled, booked prices kept). */
  initial?: PadInitialOrder;
  locale: Locale;
}) {
  const t = useTranslations('orders.pad');
  const router = useRouter();
  const [state, formAction] = useFormState<ActionResult | null, FormData>(saveOrderAction, null);

  const [customerId, setCustomerId] = useState(initial?.customer_id ?? '');
  const [mode, setMode] = useState<Mode>('pcs');
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial?.lines ?? {}).map(([id, l]) => [id, String(l.qty)])),
  );
  const [perBox, setPerBox] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [despatch, setDespatch] = useState('');
  const [filter, setFilter] = useState('');
  const [openCo, setOpenCo] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (state?.ok) router.push(state.redirectTo ?? '/orders');
  }, [state, router]);

  const groupOf = (s: SkuOption) =>
    s.product_group_id ? kitePricing.groups[s.product_group_id] : undefined;

  const sheet = useMemo(
    () =>
      buildKiteSheet(skus, (s) => {
        const g = groupOf(s);
        return { company: g ? (companyNames[g.company_id] ?? '') : '', group: g?.name ?? '' };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [skus, kitePricing],
  );
  const skuById = useMemo(() => new Map(skus.map((s) => [s.id, s])), [skus]);

  /** "Pieces per box" goes by size (900 Mtr, 250 Gms…); other items per product. */
  const boxKey = (id: string) => {
    const s = skuById.get(id);
    const p = s ? parseKiteName(s.design_name) : null;
    return p ? p.size : `sku:${id}`;
  };
  const boxLabel = (k: string) =>
    k.startsWith('sku:') ? (skuById.get(k.slice(4))?.design_name ?? '') : k;

  function piecesOf(id: string): number {
    const q = num(qty[id]);
    return mode === 'pcs' ? q : q * num(perBox[boxKey(id)]);
  }

  function priceOf(s: SkuOption) {
    const g = groupOf(s);
    // Editing: a line already on the order keeps its booked price (unless
    // the party was changed); new lines get today's price.
    const booked = initial?.lines[s.id];
    if (booked && customerId === initial?.customer_id) {
      return {
        rate: booked.rate,
        discount_pct: booked.discount_pct,
        hsn_code: booked.hsn_code,
        gst_pct: booked.gst_pct,
      };
    }
    return {
      rate: s.price,
      discount_pct: g ? kiteDiscountFor(kitePricing, customerId, g.company_id) : 0,
      hsn_code: g?.hsn_code ?? '',
      gst_pct: g?.gst_pct ?? 0,
    };
  }

  const entered = Object.keys(qty).filter((id) => num(qty[id]) > 0 && skuById.has(id));
  const boxKeys = mode === 'box' ? Array.from(new Set(entered.map(boxKey))) : [];
  const missingBoxSize = boxKeys.filter((k) => !num(perBox[k]));

  const lines = entered
    .map((id) => {
      const s = skuById.get(id)!;
      const pieces = piecesOf(id);
      const p = priceOf(s);
      // Kite prices include GST: the amount is qty × rate − discount.
      const amount = round2(pieces * p.rate * (1 - p.discount_pct / 100));
      return { s, pieces, p, amount };
    })
    .filter((l) => l.pieces > 0);

  const total = round2(lines.reduce((a, l) => a + l.amount, 0));
  const totalPieces = lines.reduce((a, l) => a + l.pieces, 0);

  const boxNote =
    mode === 'box' ? boxKeys.map((k) => `${boxLabel(k)} = ${num(perBox[k])} pcs`).join(', ') : '';
  const fullNotes = [
    despatch ? `${t('despatchNote')} ${despatch.split('-').reverse().join('-')}` : '',
    notes.trim(),
    boxNote ? `${t('boxNotePrefix')} ${boxNote}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 500);

  const payload = JSON.stringify({
    ...(initial ? { id: initial.id } : {}),
    business_line: 'kite',
    customer_id: customerId,
    notes: fullNotes,
    lines: lines.map(({ s, pieces, p }) => ({
      sku_id: s.id,
      sku_snapshot: {
        sku_code: s.sku_code,
        design_name: s.design_name,
        pack_size: s.pack_size,
        is_discountable: s.is_discountable,
      },
      description: s.design_name,
      hsn_code: p.hsn_code,
      uom: 'Pcs',
      rate: p.rate,
      discount_pct: p.discount_pct,
      gst_pct: p.gst_pct,
      qty: pieces,
    })),
  });

  const customer = customers.find((c) => c.id === customerId);

  const setQ = (id: string, v: string) => setQty((c) => ({ ...c, [id]: v }));
  const qtyInput = (s: SkuOption, label?: string) => (
    <input
      key={s.id}
      type="number"
      inputMode="numeric"
      min="0"
      step="1"
      value={qty[s.id] ?? ''}
      onChange={(e) => setQ(s.id, e.target.value)}
      title={`${s.design_name} — ${formatRupees(s.price, locale)}`}
      aria-label={label ? `${s.design_name} (${label})` : s.design_name}
      className={`block w-full min-w-0 rounded border px-0 py-1 text-center tabular-nums [appearance:textfield] focus:border-brand-700 focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${num(qty[s.id]) > 0 ? 'border-emerald-500 bg-emerald-50 font-semibold' : 'border-neutral-300 bg-white'}`}
    />
  );

  const renderBlock = (b: SheetBlock, key: number) => {
    const { def } = b;
    return (
      <div key={key} className="overflow-hidden rounded-lg border border-neutral-300 bg-white">
        <table className="w-full table-fixed border-collapse text-xs sm:text-sm">
          <colgroup>
            <col
              className={def.wide ? 'w-[5.5rem] sm:w-28' : def.cols.length === 1 ? '' : 'w-[42%]'}
            />
            {def.cols.map((c, i) => (
              <col key={i} className={def.cols.length === 1 ? 'w-16' : ''} />
            ))}
          </colgroup>
          <thead className="bg-neutral-100 text-neutral-800">
            <tr>
              <th
                rowSpan={def.groups ? 2 : 1}
                className="border-b border-r border-neutral-300 px-1.5 py-1 text-left font-semibold"
              >
                {def.title}
              </th>
              {def.groups
                ? def.groups.map((g, i) => (
                    <th
                      key={i}
                      colSpan={g.span}
                      className="border-b border-l border-neutral-300 px-0.5 py-0.5 text-center font-semibold"
                    >
                      {g.label}
                    </th>
                  ))
                : def.cols.map((c, i) => (
                    <th
                      key={i}
                      className="border-b border-l border-neutral-300 px-0.5 py-1 text-center font-medium"
                    >
                      {c.label}
                    </th>
                  ))}
            </tr>
            {def.groups ? (
              <tr className="text-[11px] text-neutral-600">
                {def.cols.map((c, i) => (
                  <th
                    key={i}
                    className="border-b border-l border-neutral-300 px-0 py-0.5 text-center"
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {b.rows.map((r, ri) => (
              <tr key={ri} className="border-b border-neutral-200 last:border-b-0">
                <th className="break-words border-r border-neutral-300 px-1.5 py-0.5 text-left font-medium leading-tight text-neutral-900">
                  {r.label}
                </th>
                {r.cells.map((cell, ci) => (
                  <td
                    key={ci}
                    className={`border-l border-neutral-200 p-0.5 align-middle ${cell.skus.length === 0 ? 'bg-neutral-100 text-center text-neutral-400' : ''}`}
                  >
                    {cell.skus.length === 0 ? (
                      '×'
                    ) : cell.skus.length === 1 ? (
                      qtyInput(cell.skus[0]!.sku)
                    ) : (
                      <div className="space-y-0.5">
                        {cell.skus.map((it) => (
                          <div key={it.sku.id}>
                            <div
                              className="truncate text-center text-[9px] leading-tight text-neutral-500"
                              title={it.sku.design_name}
                            >
                              {it.variant}
                            </div>
                            {qtyInput(it.sku, it.variant)}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const [main, side, ...rest] = sheet.blocks;

  const f = filter.trim().toLowerCase();
  const others = sheet.others.map((o) => ({
    company: o.company,
    groups: o.groups
      .map((g) => ({
        group: g.group,
        skus: f
          ? g.skus.filter(
              (s) =>
                s.design_name.toLowerCase().includes(f) ||
                g.group.toLowerCase().includes(f) ||
                o.company.toLowerCase().includes(f),
            )
          : g.skus,
      }))
      .filter((g) => g.skus.length > 0),
  }));
  const anyOther = sheet.others.some((o) => o.groups.length > 0);
  // Company sections start closed; searching opens the ones that match.
  const isOpen = (company: string) => (f ? true : openCo[company] === true);
  const enteredIn = (o: { groups: { skus: SkuOption[] }[] }) =>
    o.groups.reduce((a, g) => a + g.skus.filter((s) => num(qty[s.id]) > 0).length, 0);

  return (
    <form action={formAction} className="space-y-3 pb-24">
      <input type="hidden" name="payload" value={payload} />

      {/* Header like the paper: Name / City / Despatch on date */}
      <section className="grid gap-3 rounded-lg border border-neutral-300 bg-white p-3 sm:grid-cols-[1fr_auto_auto]">
        <div>
          <label htmlFor="pad_customer" className="label-base">
            {t('party')}
          </label>
          <PartyPicker
            id="pad_customer"
            value={customerId}
            onChange={setCustomerId}
            options={customers}
            placeholder={t('partyPlaceholder')}
          />
          {customer?.city ? (
            <p className="mt-1 text-xs text-neutral-600">{customer.city}</p>
          ) : !customerId ? (
            <p className="mt-1 text-xs text-amber-700">{t('partyFirst')}</p>
          ) : null}
        </div>
        <div>
          <label htmlFor="pad_despatch" className="label-base">
            {t('despatch')}
          </label>
          <input
            id="pad_despatch"
            type="date"
            value={despatch}
            onChange={(e) => setDespatch(e.target.value)}
            className="input-base"
          />
        </div>
        <div>
          <div className="label-base">{t('countIn')}</div>
          <div className="flex gap-2">
            {(['pcs', 'box'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`btn-ghost border px-3 ${mode === m ? 'border-brand-700 bg-brand-50 text-brand-900' : 'border-neutral-300'}`}
              >
                {m === 'pcs' ? t('pieces') : t('boxes')}
              </button>
            ))}
          </div>
        </div>
      </section>

      {mode === 'box' ? (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="mb-2 text-amber-900">{t('boxHint')}</p>
          {boxKeys.length === 0 ? null : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {boxKeys.map((k) => (
                <label key={k} className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 truncate" title={boxLabel(k)}>
                    {boxLabel(k)}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    value={perBox[k] ?? ''}
                    onChange={(e) => setPerBox((c) => ({ ...c, [k]: e.target.value }))}
                    aria-label={t('perBoxFor', { size: boxLabel(k) })}
                    placeholder={t('perBoxShort')}
                    className={`w-16 rounded border px-1 py-1 text-center ${missingBoxSize.includes(k) ? 'border-red-500 bg-red-50' : 'border-amber-300 bg-white'}`}
                  />
                </label>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Main grid with the smaller blocks packed under it (no empty gaps);
          the long Name list beside it, like the paper. */}
      <div className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-3">
          {main ? renderBlock(main, 0) : null}
          <div className="columns-1 gap-3 sm:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
            {rest.map((b, i) => renderBlock(b, i + 2))}
          </div>
        </div>
        {side ? renderBlock(side, 1) : null}
      </div>

      {/* After the sheet: every other product, by company — Kite, Ready, Firki… */}
      {anyOther ? (
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t('filterPlaceholder')}
          className="input-base"
        />
      ) : null}
      {others
        .filter((o) => !f || o.groups.length > 0)
        .map((o) => (
          <section key={o.company} className="rounded-lg border border-neutral-300 bg-white">
            <button
              type="button"
              onClick={() => setOpenCo((c) => ({ ...c, [o.company]: !c[o.company] }))}
              aria-expanded={isOpen(o.company)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-neutral-400 text-base font-bold leading-none text-neutral-700">
                {isOpen(o.company) ? '−' : '+'}
              </span>
              <span className="flex-1 text-base font-semibold text-neutral-900">{o.company}</span>
              <span className="text-xs text-neutral-500">
                {t('itemCount', { count: o.groups.reduce((a, g) => a + g.skus.length, 0) })}
                {enteredIn(o) > 0 ? (
                  <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800">
                    {t('enteredCount', { count: enteredIn(o) })}
                  </span>
                ) : null}
              </span>
            </button>
            {!isOpen(o.company) ? null : o.groups.length === 0 ? (
              <p className="border-t border-neutral-200 p-3 text-sm text-neutral-500">
                {t('noProductsYet')}
              </p>
            ) : (
              <div className="space-y-3 border-t border-neutral-200 p-3">
                {o.groups.map((g) => (
                  <div key={g.group}>
                    {o.groups.length > 1 || g.group.toUpperCase() !== o.company.toUpperCase() ? (
                      <div className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">
                        {g.group}
                      </div>
                    ) : null}
                    <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
                      {g.skus.map((s) => (
                        <li key={s.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm" title={s.design_name}>
                            {s.design_name}
                          </span>
                          <div className="w-16 shrink-0">{qtyInput(s)}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}

      <section className="rounded-lg border border-neutral-300 bg-white p-3">
        <label htmlFor="pad_notes" className="label-base">
          {t('notes')}
        </label>
        <textarea
          id="pad_notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={400}
          className="input-base resize-y"
        />
      </section>

      {state && state.ok === false ? <ServerError messageKey={state.messageKey} /> : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="mx-auto flex max-w-screen-xl flex-wrap items-center gap-x-6 gap-y-2">
          <div className="text-sm text-neutral-700">
            {t('summary', { items: lines.length, pieces: totalPieces })}
          </div>
          <div className="text-lg font-semibold tabular-nums text-neutral-900">
            {formatRupees(total, locale)}
          </div>
          {missingBoxSize.length > 0 ? (
            <div className="text-sm font-medium text-red-700">{t('needBoxSize')}</div>
          ) : null}
          <div className="ml-auto">
            {lines.length > 0 && customerId && missingBoxSize.length === 0 ? (
              <SubmitButton
                label={initial ? t('saveChanges') : t('save')}
                pendingLabel={t('saving')}
                className="btn-primary !w-auto px-6"
              />
            ) : (
              <button type="button" disabled className="btn-primary !w-auto px-6 opacity-50">
                {initial ? t('saveChanges') : t('save')}
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
