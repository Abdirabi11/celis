'use client';

import { CircleCheckIcon, CircleXIcon, ClockIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { listingPath } from '@celis/contracts/listing-url';
import type { Outcome } from '@celis/selling/machine';
import { isReviewOpen } from '@celis/selling/review-hours';
import type { ReviewHours } from '@celis/selling/review-hours';

import { buttonClass } from '@/components/ui';

const LOOK = {
  active: { Icon: CircleCheckIcon, colour: 'text-success' },
  pending_review: { Icon: ClockIcon, colour: 'text-primary' },
  rejected: { Icon: CircleXIcon, colour: 'text-danger' },
} as const;

/** What became of it: online, being reviewed, or refused. Plain links: the draft is over. */
export function OutcomeScreen({
  outcome,
  reasons,
  hours,
}: {
  outcome: Outcome;
  /** By code, in the language of the page. */
  reasons: Record<string, string>;
  hours: ReviewHours;
}) {
  const t = useTranslations('sell');
  const locale = useLocale();
  const { id, title, status, rejectionReason } = outcome;
  const { Icon, colour } = LOOK[status];
  const time = (hour: number) => `\u2066${String(hour).padStart(2, '0')}:00\u2069`;
  const [heading, text] = {
    active: [t('liveTitle'), t('liveText')],
    pending_review: [
      t('reviewTitle'),
      isReviewOpen(hours)
        ? t('reviewSoon', { minutes: hours.targetSec / 60 })
        : t('reviewMorning', { from: time(hours.opensAtHour), to: time(hours.closesAtHour) }),
    ],
    rejected: [t('rejectedTitle'), reasons[rejectionReason ?? 'other'] ?? reasons.other ?? ''],
  }[status] as [string, string];
  return (
    <div
      role="status"
      data-outcome={status}
      className="flex flex-col items-center gap-3 rounded-lg border bg-surface px-5 py-10 text-center"
    >
      <Icon aria-hidden className={`size-12 ${colour}`} />
      <h1 className="text-xl font-bold">{heading}</h1>
      <p>{text}</p>
      <p className="font-medium">
        <bdi>{title}</bdi>
      </p>
      <div className="mt-3 flex w-full max-w-xs flex-col gap-2">
        {status === 'rejected' ? (
          <a href={`/${locale}/me/listings/${id}/edit`} className={buttonClass()}>
            {t('rejectedEdit')}
          </a>
        ) : (
          <a href={`/${locale}${listingPath(id, title)}`} className={buttonClass()}>
            {t('seeListing')}
          </a>
        )}
        <a href={`/${locale}/me/listings`} className={buttonClass('outline')}>
          {t('myListings')}
        </a>
        <a href={`/${locale}/post`} className={buttonClass('link')}>
          {t('another')}
        </a>
      </div>
    </div>
  );
}
