'use client';

import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ServerError, SubmitButton } from '@/components/form-status';
import type { ActionResult } from '@/lib/rpc/action-result';
import type { EwbProblem } from '@/lib/billing/ewaybill';
import { saveEwaybillAction } from '../actions';

export interface EwbPanelValues {
  trans_mode: number;
  vehicle_no: string | null;
  transporter_name: string | null;
  transporter_id: string | null;
  trans_doc_no: string | null;
  trans_doc_date: string | null;
  trans_distance_km: number | null;
  ewb_no: string | null;
  ewb_date: string | null;
}

/**
 * E-way bill on an issued kite bill:
 *   1. transport details → Save
 *   2. Download e-way bill file → upload on the portal (Generate Bulk)
 *   3. type the e-way bill number the portal gives → Save (prints on the bill)
 */
export function EwaybillPanel({
  invoiceId,
  values,
  problems,
  needed,
  canDownload,
}: {
  invoiceId: string;
  values: EwbPanelValues;
  problems: EwbProblem[];
  /** Bill value is ₹50,000 or more. */
  needed: boolean;
  /** Issued bill (drafts can't be uploaded yet). */
  canDownload: boolean;
}) {
  const t = useTranslations('billing.ewb');
  const router = useRouter();
  const [state, formAction] = useFormState<ActionResult | null, FormData>(saveEwaybillAction, null);
  const [mode, setMode] = useState(String(values.trans_mode || 1));
  const [open, setOpen] = useState(needed || !!values.ewb_no || !!values.vehicle_no);

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  const road = mode === '1';

  return (
    <section className="mb-4 rounded-lg border border-sky-300 bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-neutral-400 text-base font-bold leading-none">
          {open ? '−' : '+'}
        </span>
        <span className="flex-1 font-semibold text-neutral-900">{t('title')}</span>
        {values.ewb_no ? (
          <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-sm font-semibold text-emerald-800">
            {t('ewbBadge', { no: values.ewb_no })}
          </span>
        ) : needed ? (
          <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            {t('neededBadge')}
          </span>
        ) : (
          <span className="text-xs text-neutral-500">{t('optionalBadge')}</span>
        )}
      </button>

      {open ? (
        <form action={formAction} className="space-y-4 border-t border-neutral-200 p-4">
          <input type="hidden" name="id" value={invoiceId} />

          <div>
            <h3 className="mb-2 text-sm font-semibold text-neutral-800">{t('step1')}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="label-base">{t('mode')}</span>
                <select
                  name="trans_mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="input-base"
                >
                  <option value="1">{t('modeRoad')}</option>
                  <option value="2">{t('modeRail')}</option>
                  <option value="3">{t('modeAir')}</option>
                  <option value="4">{t('modeShip')}</option>
                </select>
              </label>
              <label className="block">
                <span className="label-base">{t('distance')}</span>
                <input
                  name="trans_distance_km"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={4000}
                  defaultValue={values.trans_distance_km ?? ''}
                  placeholder="km"
                  className="input-base"
                />
              </label>
              {road ? (
                <label className="block">
                  <span className="label-base">{t('vehicleNo')}</span>
                  <input
                    name="vehicle_no"
                    defaultValue={values.vehicle_no ?? ''}
                    placeholder="GJ15AB1234"
                    autoCapitalize="characters"
                    className="input-base uppercase"
                  />
                </label>
              ) : (
                <input type="hidden" name="vehicle_no" value="" />
              )}
              <label className="block">
                <span className="label-base">{t('transporterName')}</span>
                <input
                  name="transporter_name"
                  defaultValue={values.transporter_name ?? ''}
                  className="input-base"
                />
              </label>
              <label className="block">
                <span className="label-base">{t('transporterId')}</span>
                <input
                  name="transporter_id"
                  defaultValue={values.transporter_id ?? ''}
                  placeholder={t('transporterIdPh')}
                  autoCapitalize="characters"
                  className="input-base uppercase"
                />
              </label>
              <label className="block">
                <span className="label-base">{road ? t('lrNo') : t('docNo')}</span>
                <input
                  name="trans_doc_no"
                  defaultValue={values.trans_doc_no ?? ''}
                  className="input-base"
                />
              </label>
              <label className="block">
                <span className="label-base">{road ? t('lrDate') : t('docDate')}</span>
                <input
                  name="trans_doc_date"
                  type="date"
                  defaultValue={values.trans_doc_date ?? ''}
                  className="input-base"
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-neutral-500">{road ? t('roadHint') : t('otherHint')}</p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-neutral-800">{t('step2')}</h3>
            {problems.length > 0 ? (
              <ul className="mb-2 list-inside list-disc rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                {problems.map((p) => (
                  <li key={p}>{t(`problems.${p}`)}</li>
                ))}
              </ul>
            ) : null}
            {canDownload && problems.length === 0 ? (
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={`/billing/invoices/${invoiceId}/ewaybill`}
                  className="btn-primary !w-auto px-4"
                >
                  {t('download')}
                </a>
                <a
                  href="https://ewaybillgst.gov.in/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-800 text-sm underline"
                >
                  {t('openPortal')}
                </a>
              </div>
            ) : (
              <button type="button" disabled className="btn-primary !w-auto px-4 opacity-50">
                {t('download')}
              </button>
            )}
            <p className="mt-1 text-xs text-neutral-500">{t('uploadHint')}</p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-neutral-800">{t('step3')}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="label-base">{t('ewbNo')}</span>
                <input
                  name="ewb_no"
                  inputMode="numeric"
                  defaultValue={values.ewb_no ?? ''}
                  placeholder="12 digits"
                  className="input-base font-mono"
                />
              </label>
              <label className="block">
                <span className="label-base">{t('ewbDate')}</span>
                <input
                  name="ewb_date"
                  type="date"
                  defaultValue={values.ewb_date ?? ''}
                  className="input-base"
                />
              </label>
            </div>
          </div>

          {state && state.ok === false ? <ServerError messageKey={state.messageKey} /> : null}
          {state?.ok ? <p className="text-sm font-medium text-emerald-700">{t('saved')}</p> : null}
          <SubmitButton
            label={t('save')}
            pendingLabel={t('saving')}
            className="btn-primary !w-auto px-6"
          />
        </form>
      ) : null}
    </section>
  );
}
