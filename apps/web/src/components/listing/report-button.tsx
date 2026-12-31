'use client';

import { FlagIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { ReportReason } from '@celis/contracts';

import { Dialog } from '@/components/dialog';
import { Button, buttonClass, FormError } from '@/components/ui';
import { postAsUser } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

const DETAILS_MAX = 1000;

export function ReportButton({
  listingId,
  reasons,
  isSignedIn,
  loginHref,
}: {
  listingId: string;
  reasons: readonly ReportReason[];
  isSignedIn: boolean;
  loginHref: string;
}) {
  const t = useTranslations('actions');
  const [isOpen, setIsOpen] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [needsReason, setNeedsReason] = useState(false);
  const { submit, isPending, error } = useSubmit();
  const label = (
    <>
      <FlagIcon aria-hidden className="size-5" />
      {t('report')}
    </>
  );
  if (!isSignedIn) {
    return (
      <a href={loginHref} rel="nofollow" className={buttonClass('outline')}>
        {label}
      </a>
    );
  }
  const send = (form: FormData) => {
    const reason = form.get('reason');
    setNeedsReason(reason === null);
    if (reason === null) return;
    submit(async () => {
      const body = { reason, details: form.get('details') };
      await postAsUser(`/api/account/listings/${listingId}/report`, body, loginHref);
      setIsDone(true);
      setIsOpen(false);
    });
  };
  return (
    <>
      <Button
        variant="outline"
        disabled={isDone}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {label}
      </Button>
      <p role="status" className={isDone ? 'self-center text-sm' : 'sr-only'}>
        {isDone && t('reportDone')}
      </p>
      <Dialog
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
        }}
        title={t('reportTitle')}
        closeLabel={t('close')}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(new FormData(event.currentTarget));
          }}
        >
          <fieldset>
            <legend className="sr-only">{t('reportTitle')}</legend>
            {reasons.map((reason) => (
              <label key={reason} className="flex min-h-tap items-center gap-3">
                <input type="radio" name="reason" value={reason} className="size-5" />
                {t(`reasons.${reason}`)}
              </label>
            ))}
          </fieldset>
          <label className="mt-3 block text-sm font-medium">
            {t('reportDetails')}
            <textarea
              name="details"
              rows={3}
              maxLength={DETAILS_MAX}
              className="mt-1 w-full rounded-md border border-line-strong bg-surface p-3 text-base"
            />
          </label>
          <FormError text={needsReason ? t('reasonNeeded') : error} />
          <Button type="submit" disabled={isPending} className="mt-3 w-full">
            {t('reportSend')}
          </Button>
        </form>
      </Dialog>
    </>
  );
}
