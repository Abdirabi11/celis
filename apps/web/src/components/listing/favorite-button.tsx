'use client';

import { HeartIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, buttonClass, FormError } from '@/components/ui';
import { cn } from '@/lib/cn';
import { postAsUser } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

export function FavoriteButton({
  listingId,
  initial,
  loginHref,
}: {
  listingId: string;
  /** null: nobody is signed in. */
  initial: boolean | null;
  loginHref: string;
}) {
  const t = useTranslations('actions');
  const [isFavorite, setIsFavorite] = useState(initial === true);
  const { submit, isPending, error } = useSubmit();
  const label = (
    <>
      <HeartIcon aria-hidden className={cn('size-5', isFavorite && 'fill-current text-danger')} />
      {t(isFavorite ? 'favorited' : 'favorite')}
    </>
  );
  if (initial === null) {
    return (
      <a href={loginHref} rel="nofollow" className={buttonClass('outline')}>
        {label}
      </a>
    );
  }
  return (
    <>
      <Button
        variant="outline"
        aria-pressed={isFavorite}
        onClick={() => {
          if (isPending) return;
          // Shown at once; taken back when the server says no.
          setIsFavorite(!isFavorite);
          submit(async () => {
            try {
              await postAsUser(
                `/api/account/listings/${listingId}/favorite`,
                { isFavorite: !isFavorite },
                loginHref,
              );
            } catch (reason) {
              setIsFavorite(isFavorite);
              throw reason;
            }
          });
        }}
      >
        {label}
      </Button>
      <FormError text={error} />
    </>
  );
}
