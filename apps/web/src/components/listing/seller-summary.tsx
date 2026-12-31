import { BadgeCheckIcon, UserRoundIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { PublicProfile } from '@celis/contracts';

/** Name, picture and signs of trust. */
export function SellerSummary({
  seller,
  as: Name = 'p',
}: {
  seller: PublicProfile;
  as?: 'p' | 'h1';
}) {
  const t = useTranslations();
  return (
    <div className="flex items-start gap-4">
      <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-primary-soft-text">
        <UserRoundIcon aria-hidden className="size-7" />
        {seller.avatarUrl && (
          <div data-photo="" suppressHydrationWarning className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- from the CDN, small already */}
            <img
              src={seller.avatarUrl}
              alt=""
              width={56}
              height={56}
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-1">
        <Name className="text-lg font-semibold break-words">
          <bdi>{seller.displayName ?? t('seller.nameless')}</bdi>
        </Name>
        <p className="text-sm text-ink-muted">
          {t('account.memberSince', { date: new Date(seller.memberSince) })}
        </p>
        <p className="text-sm text-ink-muted">
          {t('seller.online', { count: seller.activeListings })}
        </p>
        {seller.badges.length > 0 && (
          <ul className="flex flex-wrap gap-2 pt-1">
            {seller.badges.map((badge) => (
              <li
                key={badge}
                className="inline-flex items-center gap-1 rounded-full bg-success-soft px-3 py-1 text-sm font-medium text-success"
              >
                <BadgeCheckIcon aria-hidden className="size-4" />
                {t(`seller.${badge}`)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
