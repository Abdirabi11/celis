'use client';

import { BanIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Dialog } from '@/components/dialog';
import { Button, buttonClass, FormError } from '@/components/ui';
import { postAsUser } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

/** Blocks the seller after a question, or takes it back. */
export function BlockButton({
  sellerId,
  isBlocked,
  loginHref,
}: {
  sellerId: string;
  /** null: nobody is signed in. */
  isBlocked: boolean | null;
  loginHref: string;
}) {
  const t = useTranslations('actions');
  const router = useRouter();
  const [isAsking, setIsAsking] = useState(false);
  const { submit, isPending, error } = useSubmit();
  const label = (
    <>
      <BanIcon aria-hidden className="size-5" />
      {t(isBlocked ? 'unblock' : 'block')}
    </>
  );
  if (isBlocked === null) {
    return (
      <a href={loginHref} rel="nofollow" className={buttonClass('outline')}>
        {label}
      </a>
    );
  }
  const change = () => {
    submit(async () => {
      await postAsUser(`/api/account/blocks/${sellerId}`, { isBlocked: !isBlocked }, loginHref);
      setIsAsking(false);
      // The page shows or hides the contact buttons.
      router.refresh();
    });
  };
  return (
    <>
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => {
          if (isBlocked) change();
          else setIsAsking(true);
        }}
      >
        {label}
      </Button>
      {!isAsking && <FormError text={error} />}
      <Dialog
        isOpen={isAsking}
        onClose={() => {
          setIsAsking(false);
        }}
        title={t('blockTitle')}
        closeLabel={t('close')}
      >
        <p>{t('blockText')}</p>
        <FormError text={error} />
        <Button variant="danger" disabled={isPending} onClick={change} className="mt-5 w-full">
          {t('block')}
        </Button>
      </Dialog>
    </>
  );
}
