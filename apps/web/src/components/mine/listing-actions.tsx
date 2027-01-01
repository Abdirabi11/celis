'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { Dialog } from '@/components/dialog';
import { useTexts } from '@/components/texts';
import { Button, buttonClass, FormError } from '@/components/ui';
import { goTo, postJson, PostError } from '@/lib/post';
import { browserDrafts } from '@/lib/selling/store';

type Action = 'mark-sold' | 'renew' | 'bump' | 'delete';

interface Props {
  id: string;
  userId: string;
  edit: 'edit' | 'continue' | 'copy' | null;
  canMarkSold: boolean;
  /** `from`: the day from which it is possible; null = now. */
  renew: { left: number; from: string | null } | null;
  bump: { from: string | null } | null;
}

/** What the seller can do with a listing. What is not possible yet says when. */
export function ListingActions({ id, userId, edit, canMarkSold, renew, bump }: Props) {
  const t = useTranslations('mine');
  const locale = useLocale();
  const router = useRouter();
  const [asking, setAsking] = useState<'mark-sold' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const refusal = useRefusal();
  const closeLabel = useTranslations('sell')('close');

  const run = (action: Action) => {
    if (isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        await postJson(`/api/account/listings/${id}/${action}`);
        // Or "new listing" would bring it back.
        if (action === 'delete') await forgetDraftsOf(userId, id);
        setAsking(null);
        router.refresh();
      } catch (reason) {
        const code = reason instanceof PostError ? reason.code : '';
        if (code === 'UNAUTHENTICATED') {
          goTo(
            `/${locale}/login?reason=expired&next=${encodeURIComponent(`/${locale}/me/listings`)}`,
          );
          return;
        }
        setError(refusal(code));
      }
    });
  };
  const close = () => {
    setAsking(null);
    setError(null);
  };
  const isRenewable = renew !== null && renew.left > 0 && renew.from === null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {edit && (
          <Link
            href={`/${locale}/me/listings/${id}/edit`}
            prefetch={false}
            className={buttonClass(edit === 'edit' ? 'outline' : 'primary')}
          >
            {t(edit === 'edit' ? 'edit' : edit === 'continue' ? 'continueDraft' : 'postAgain')}
          </Link>
        )}
        {canMarkSold && (
          <Button
            variant="outline"
            disabled={isPending}
            onClick={() => {
              setAsking('mark-sold');
            }}
          >
            {t('markSold')}
          </Button>
        )}
        {renew && (
          <Button
            variant="outline"
            disabled={isPending || !isRenewable}
            aria-describedby={`${id}-renew`}
            onClick={() => {
              run('renew');
            }}
          >
            {t('renew')}
          </Button>
        )}
        {bump && (
          <Button
            variant="outline"
            disabled={isPending || bump.from !== null}
            aria-describedby={`${id}-bump`}
            onClick={() => {
              run('bump');
            }}
          >
            {t('bump')}
          </Button>
        )}
        <Button
          variant="link"
          disabled={isPending}
          onClick={() => {
            setAsking('delete');
          }}
        >
          {t('remove')}
        </Button>
      </div>
      {(renew ?? bump) && (
        <ul className="text-sm text-ink-muted">
          {renew && (
            <li id={`${id}-renew`}>
              {t('renew')}: {t('renewalsLeft', { count: renew.left })}
              {renew.left > 0 && renew.from && ` · ${t('renewFrom', { date: renew.from })}`}
            </li>
          )}
          {bump && (
            <li id={`${id}-bump`}>
              {t('bump')}: {bump.from ? t('bumpFrom', { date: bump.from }) : t('bumpHint')}
            </li>
          )}
        </ul>
      )}
      <FormError text={asking === null ? error : null} />
      <Dialog
        isOpen={asking !== null}
        onClose={close}
        title={t(asking === 'delete' ? 'removeTitle' : 'soldTitle')}
        closeLabel={closeLabel}
      >
        <p>{t(asking === 'delete' ? 'removeQuestion' : 'soldQuestion')}</p>
        <FormError text={error} />
        <Button
          variant={asking === 'delete' ? 'danger' : 'primary'}
          disabled={isPending}
          className="mt-4 w-full"
          onClick={() => {
            if (asking) run(asking);
          }}
        >
          {t(asking === 'delete' ? 'remove' : 'markSold')}
        </Button>
      </Dialog>
    </div>
  );
}

/** The text for a refusal: of this list, of the posting flow, or a general one. */
function useRefusal() {
  const mine = useTranslations('mine');
  const sell = useTranslations('sell');
  const codes = useTexts('codes');
  return (code: string): string => {
    const own = `refusals.${code}` as Parameters<typeof mine>[0];
    if (mine.has(own)) return mine(own);
    const shared = `refusals.${code}` as Parameters<typeof sell>[0];
    if (sell.has(shared)) return sell(shared);
    return codes[code === 'SERVICE_UNAVAILABLE' ? code : 'fallback'];
  };
}

async function forgetDraftsOf(userId: string, listingId: string): Promise<void> {
  try {
    for (const { key, draft } of await browserDrafts.list(userId)) {
      if (draft.listingId === listingId) await browserDrafts.remove(key);
    }
  } catch {
    // No storage, no drafts.
  }
}
