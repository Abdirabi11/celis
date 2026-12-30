'use client';

import Link from 'next/link';

import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Person, StatusBadge, Thumb } from '@/components/moderation/bits';
import { HighlightedText } from '@/components/moderation/highlighted-text';
import { Photos } from '@/components/moderation/photos';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDate, formatDateTime, formatPrice } from '@/lib/format';
import { labelOf } from '@/lib/labels';
import type { ReviewView } from '@/lib/review';

import type { ReactNode } from 'react';

/** Everything about a listing that a decision may depend on. */
export function ListingReviewDetails({
  view,
  zoomed,
  onZoom,
}: {
  view: ReviewView;
  zoomed: number | null;
  onZoom: (index: number | null) => void;
}) {
  const { review } = useMessages();
  const { listing, terms } = view;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-4">
        <Card>
          <Photos photos={listing.photos} zoomed={zoomed} onZoom={onZoom} />
        </Card>
        <Section title={review.description}>
          {listing.owner?.contactInfoRemoved && (
            <p className="mb-3 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
              {review.contactRemoved}
            </p>
          )}
          <p className="whitespace-pre-line">
            <HighlightedText
              text={listing.description}
              marks={terms.filter((term) => term.field === 'description')}
            />
          </p>
        </Section>
        <Lookalikes view={view} />
      </div>
      <div className="space-y-4">
        <PriceCheck view={view} />
        <Details view={view} />
        <SellerCard seller={view.seller} />
        <History view={view} />
      </div>
    </div>
  );
}

/** The title with its marks, for the heading of the page. */
export function ReviewTitle({ view: { listing, terms } }: { view: ReviewView }) {
  return (
    <HighlightedText text={listing.title} marks={terms.filter((term) => term.field === 'title')} />
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <section aria-label={title}>
        <h3 className="mb-3 font-medium">{title}</h3>
        {children}
      </section>
    </Card>
  );
}

function PriceCheck({ view: { listing, priceRange } }: { view: ReviewView }) {
  const { review } = useMessages();
  const { priceMinor, currency } = listing;
  const price = (minor: number) => formatPrice(minor, currency);
  return (
    <Section title={review.price}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-2xl font-semibold tabular-nums">
          {listing.isFree ? review.free : price(priceMinor)}
        </span>
        {listing.isNegotiable && <Badge>{review.negotiable}</Badge>}
        {priceRange && !listing.isFree && (
          <Badge
            data-testid="price-check"
            tone={
              priceMinor < priceRange.lowMinor || priceMinor > priceRange.highMinor
                ? 'warning'
                : 'good'
            }
          >
            {priceMinor < priceRange.lowMinor
              ? review.belowUsual
              : priceMinor > priceRange.highMinor
                ? review.aboveUsual
                : review.usual}
          </Badge>
        )}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {priceRange
          ? formatMessage(review.usualPrice, {
              low: price(priceRange.lowMinor),
              high: price(priceRange.highMinor),
              median: price(priceRange.medianMinor),
              count: priceRange.count,
            })
          : review.noUsualPrice}
      </p>
    </Section>
  );
}

function Details({ view: { listing, names, terms } }: { view: ReviewView }) {
  const { review, conditions } = useMessages();
  const marksIn = (field: string) => terms.filter((term) => term.field === field);
  const place = [names.district, names.city].filter((name) => name !== null).join(', ');
  const rows: [string, ReactNode][] = [
    [review.category, names.category],
    [review.condition, conditions[listing.condition]],
    [
      review.place,
      <>
        {place}
        {listing.landmarkText && (
          <>
            {' · '}
            <HighlightedText text={listing.landmarkText} marks={marksIn('landmarkText')} />
          </>
        )}
      </>,
    ],
    ...names.attributes.map(({ key, label, text }): [string, ReactNode] => {
      const marks = marksIn(`attributes.${key}`);
      const raw = listing.attributes[key];
      // The marks belong to the seller's own words, not to our name of an option.
      return [
        label,
        marks.length > 0 && typeof raw === 'string' ? (
          <HighlightedText text={raw} marks={marks} />
        ) : (
          text
        ),
      ];
    }),
    [review.created, formatDateTime(listing.createdAt)],
  ];
  return (
    <Section title={review.details}>
      <Facts rows={rows} />
    </Section>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SellerCard({ seller }: { seller: ReviewView['seller'] }) {
  const { review, tiers, statuses } = useMessages();
  const counts = Object.entries(seller.listingCounts);
  return (
    <Section title={review.seller}>
      <Person person={seller} />
      <p className="mt-1 text-sm text-muted-foreground">
        {tiers[seller.trustTier]} ·{' '}
        {formatMessage(review.memberSince, { date: formatDate(seller.createdAt) })}
      </p>
      <p className="mt-1 text-sm">
        {counts
          .map(([status, count]) => `${labelOf(statuses, status)}: ${String(count)}`)
          .join(' · ')}
      </p>

      <h4 className="mt-4 mb-1 text-sm font-medium">{review.linked}</h4>
      {seller.linkedAccounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{review.noLinked}</p>
      ) : (
        <>
          <ul className="space-y-1">
            {seller.linkedAccounts.map((account) => (
              <li key={account.id}>
                <Person person={account} />{' '}
                <span className="text-sm text-muted-foreground">
                  {formatMessage(review.sharedDevices, { count: account.sharedDevices })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{review.linkedHint}</p>
        </>
      )}

      <h4 className="mt-4 mb-2 text-sm font-medium">{review.otherListings}</h4>
      {seller.otherListings.length === 0 ? (
        <p className="text-sm text-muted-foreground">{review.noOtherListings}</p>
      ) : (
        <ul className="space-y-2">
          {seller.otherListings.map((listing) => (
            <li key={listing.id} className="flex items-center gap-3 text-sm">
              <Thumb src={listing.image} />
              <div className="min-w-0">
                <Link
                  href={`/listings/${listing.id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  <bdi>{listing.title}</bdi>
                </Link>
                <p className="flex items-center gap-2">
                  {formatPrice(listing.priceMinor, listing.currency)}
                  <StatusBadge status={listing.status} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Lookalikes({ view: { matches, seller } }: { view: ReviewView }) {
  const { review } = useMessages();
  return (
    <Section title={review.matches}>
      {matches.length === 0 && <p className="text-sm text-muted-foreground">{review.noMatches}</p>}
      <ul className="space-y-5">
        {matches.map((match) => (
          <li key={match.listing.id}>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                href={`/listings/${match.listing.id}`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                <bdi>{match.listing.title}</bdi>
              </Link>
              {formatPrice(match.listing.priceMinor, match.listing.currency)}
              <StatusBadge status={match.listing.status} />
              {match.isSameText && <Badge tone="warning">{review.sameText}</Badge>}
            </p>
            <p className="mt-1">
              <Person person={match.seller} />
              {match.seller.id === seller.id && (
                <span className="text-sm text-muted-foreground"> ({review.sameSeller})</span>
              )}
            </p>
            {match.photos.map((photo) => (
              <figure key={`${photo.mediaId} ${photo.matchImage}`} className="mt-2">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    [photo.image, review.thisListing],
                    [photo.matchImage, review.otherListing],
                  ].map(([src, label]) => (
                    <div key={label}>
                      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
                      {/* eslint-disable-next-line @next/next/no-img-element -- ready-made sizes from the CDN */}
                      <img
                        src={src}
                        alt={label}
                        loading="lazy"
                        className="aspect-4/3 w-full rounded-md bg-muted object-contain"
                      />
                    </div>
                  ))}
                </div>
                <figcaption className="mt-1 text-xs text-muted-foreground">
                  {formatMessage(review.samePhoto, { distance: photo.distance })}
                </figcaption>
              </figure>
            ))}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function History({ view: { history } }: { view: ReviewView }) {
  const { review, statuses, actions, reasons, reportReasons } = useMessages();
  return (
    <Section title={review.history}>
      {history.length === 0 && <p className="text-sm text-muted-foreground">{review.noHistory}</p>}
      <ol className="space-y-3 border-s ps-4 text-sm">
        {history.map((entry) => {
          const event =
            entry.kind === 'status'
              ? labelOf(statuses, entry.event)
              : entry.kind === 'action'
                ? labelOf(actions, entry.event)
                : review.reported;
          const reason =
            entry.reason &&
            labelOf(entry.kind === 'report' ? reportReasons : reasons, entry.reason);
          const actor = entry.actor
            ? entry.actor.isSeller
              ? review.bySeller
              : (entry.actor.displayName ?? review.noName)
            : entry.kind === 'report'
              ? null
              : review.bySystem;
          return (
            <li key={entry.id}>
              <p>
                <span className="font-medium">
                  {entry.from && `${labelOf(statuses, entry.from)} → `}
                  {event}
                </span>
                {reason && ` · ${reason}`}
              </p>
              {entry.note && (
                <p className="mt-0.5 break-words">
                  <bdi>“{entry.note}”</bdi>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {formatDateTime(entry.at)}
                {actor && ` · ${actor}`}
              </p>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
