import { ImageIcon, PackageIcon, PlusIcon } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { z } from 'zod';

import { LISTING_RULES } from '@celis/contracts';
import type { Listing, ModerationReasonCode } from '@celis/contracts';
import { listingPath } from '@celis/contracts/listing-url';
import { moderationReasonText } from '@celis/i18n';
import { allowedActions, isTab, tabOf, TABS } from '@celis/selling/mine';
import type { Tab } from '@celis/selling/mine';

import { FormMessages } from '@/components/form-messages';
import { ListingActions } from '@/components/mine/listing-actions';
import { LocalDraft } from '@/components/mine/local-draft';
import { buttonClass, EmptyState } from '@/components/ui';
import { formatPrice } from '@/server/format';
import { callApi, getMe, getOwnListing } from '@/server/user';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('mine');
  return { title: t('title'), robots: { index: false } };
}

/** `?listing=`: one listing by itself, e.g. the one that a new listing would repeat. */
export default async function MyListingsPage({ searchParams }: PageProps<'/[locale]/me/listings'>) {
  const asked = await searchParams;
  const locale = await getLocale();
  const t = await getTranslations('mine');
  const wanted = z.uuid().safeParse(asked.listing).data;
  const single = wanted === undefined ? null : await getOwnListing(wanted);
  const tab: Tab = single ? tabOf(single.status) : isTab(asked.tab) ? asked.tab : 'active';
  const cursor = z.uuid().safeParse(asked.cursor).data;
  const [{ listings, nextCursor }, me] = await Promise.all([
    single
      ? { listings: [single], nextCursor: null }
      : callApi('GET /v1/me/listings', {
          query: { status: TABS[tab], ...(cursor === undefined ? {} : { cursor }) },
        }),
    getMe(),
  ]);
  const path = `/${locale}/me/listings`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <SellLink />
      </div>
      <nav aria-label={t('title')} className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {(Object.keys(TABS) as Tab[]).map((one) => (
            <li key={one}>
              <Link
                href={`${path}?tab=${one}`}
                prefetch={false}
                aria-current={one === tab ? 'page' : undefined}
                className="flex min-h-tap items-center rounded-full border bg-surface px-4 text-sm font-medium whitespace-nowrap aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-text"
              >
                {t(`tabs.${one}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {single && (
        <p role="note" className="rounded-md bg-primary-soft p-3 text-primary-soft-text">
          {t('alreadyHere')}
        </p>
      )}
      <FormMessages sections={['mine', 'sell']}>
        {tab === 'drafts' && cursor === undefined && <LocalDraft userId={me.id} />}
        {listings.length === 0 ? (
          <EmptyState icon={<PackageIcon />} title={t('emptyTitle')} text={t('emptyText')} />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2" data-testid="my-listings">
            {listings.map((listing) => (
              <li key={listing.id}>
                <MyListing listing={listing} userId={me.id} />
              </li>
            ))}
          </ul>
        )}
      </FormMessages>
      {nextCursor && (
        <Link
          href={`${path}?tab=${tab}&cursor=${nextCursor}`}
          prefetch={false}
          className={buttonClass('outline', 'w-full')}
        >
          {t('more')}
        </Link>
      )}
    </div>
  );
}

async function SellLink() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('nav')]);
  return (
    <Link href={`/${locale}/post`} prefetch={false} className={buttonClass()}>
      <PlusIcon aria-hidden className="size-5" />
      {t('post')}
    </Link>
  );
}

async function MyListing({ listing, userId }: { listing: Listing; userId: string }) {
  const [locale, t, browse] = await Promise.all([
    getLocale(),
    getTranslations('mine'),
    getTranslations('browse'),
  ]);
  const { id, title, status, owner, photos, soldAt } = listing;
  const allowed = allowedActions(listing, LISTING_RULES.remindDaysBefore);
  // On the server: browsers on phones often do not know Somali.
  const day = (date: Date) =>
    new Intl.DateTimeFormat(`${locale}-u-nu-latn-ca-gregory`, {
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Mogadishu',
    }).format(date);
  const when =
    status === 'sold' && soldAt
      ? t('soldOn', { date: day(new Date(soldAt)) })
      : (status === 'active' || status === 'expired') && owner?.expiresAt
        ? t(status === 'active' ? 'expires' : 'expired', { date: day(new Date(owner.expiresAt)) })
        : t('changedOn', { date: day(new Date(listing.updatedAt)) });
  const cover = photos[0]?.variants.card.url;
  const name = <bdi>{title}</bdi>;
  const reason = owner?.rejectionReason as ModerationReasonCode | null | undefined;
  return (
    <article className="space-y-3 rounded-lg border bg-surface p-3" data-status={status}>
      <div className="flex gap-3">
        <div className="size-24 shrink-0 overflow-hidden rounded-md bg-line">
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- ready-made from the CDN
            <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-ink-muted">
              <ImageIcon aria-hidden className="size-8" />
            </span>
          )}
        </div>
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-semibold break-words">
            {status === 'draft' ? (
              name
            ) : (
              <Link
                href={`/${locale}${listingPath(id, title)}`}
                prefetch={false}
                className="hover:underline"
              >
                {name}
              </Link>
            )}
          </h2>
          <p className="font-bold">
            <bdi>
              {listing.isFree
                ? browse('free')
                : formatPrice(listing.priceMinor, listing.currency, locale)}
            </bdi>
          </p>
          <p className="text-sm text-ink-muted">{when}</p>
          {(status === 'active' || status === 'sold' || status === 'expired') && (
            <p className="text-sm text-ink-muted">{t('views', { count: listing.viewCount })}</p>
          )}
        </div>
      </div>
      {status === 'rejected' && (
        <p className="rounded-md bg-danger-soft p-3 text-sm text-danger">
          {moderationReasonText(reason ?? 'other', locale)}
        </p>
      )}
      <ListingActions
        id={id}
        userId={userId}
        edit={allowed.edit}
        canMarkSold={allowed.markSold}
        renew={
          allowed.renew && {
            left: allowed.renew.left,
            from: allowed.renew.from && day(allowed.renew.from),
          }
        }
        bump={allowed.bump && { from: allowed.bump.from && day(allowed.bump.from) }}
      />
    </article>
  );
}
