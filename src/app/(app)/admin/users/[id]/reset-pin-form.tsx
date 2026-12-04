'use client';

import { useFormState } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { ServerError, SubmitButton } from '@/components/form-status';
import type { ActionResult } from '@/lib/rpc/action-result';
import { resetUserPinAction } from '../actions';

export function ResetPinForm({ userId }: { userId: string }) {
  const t = useTranslations('admin.users.resetPin');
  const tCommon = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [state, formAction] = useFormState<ActionResult | null, FormData>(
    resetUserPinAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
      setOpen(false);
    }
  }, [state]);

  if (!open) {
    return (
      <div className="space-y-2">
        {state?.ok ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {t('success')}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-ghost border border-neutral-300"
        >
          {t('title')}
        </button>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3"
    >
      <input type="hidden" name="id" value={userId} />
      <p className="text-sm text-neutral-700">{tCommon('confirm.resetPinBody')}</p>
      <div>
        <label htmlFor="reset-pin" className="label-base">
          {t('newPinLabel')}
        </label>
        <input
          id="reset-pin"
          name="pin"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="new-password"
          required
          className="input-base"
        />
      </div>
      <div>
        <label htmlFor="reset-pin-confirm" className="label-base">
          {t('confirmPinLabel')}
        </label>
        <input
          id="reset-pin-confirm"
          name="pin_confirm"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="new-password"
          required
          className="input-base"
        />
      </div>
      {state && state.ok === false ? <ServerError messageKey={state.messageKey} /> : null}
      <div className="flex items-center gap-2">
        <SubmitButton
          label={t('submit')}
          pendingLabel={tCommon('actions.saving')}
          className="btn-primary !w-auto px-4"
        />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn-ghost border border-neutral-300"
        >
          {tCommon('actions.cancel')}
        </button>
      </div>
    </form>
  );
}
