import { LISTING_RULES } from '@celis/contracts';

import type { ListingStatus } from '../../../generated/prisma/client.js';

const DAY_MS = 86_400_000;
const days = (from: Date, count: number) => new Date(from.getTime() + count * DAY_MS);

export interface LifecycleDates {
  status: ListingStatus;
  expiresAt: Date | null;
  soldAt: Date | null;
}

/** Between the moment of expiry and the hourly job, the row still says "active". */
export function currentStatus({ status, expiresAt }: LifecycleDates, now: Date): ListingStatus {
  return status === 'active' && expiresAt !== null && expiresAt <= now ? 'expired' : status;
}

/** When a sold or expired listing disappears for good (blueprint §4.2). null: neither of the two. */
export function archiveDate(listing: LifecycleDates, now: Date): Date | null {
  const { expiresAt, soldAt } = listing;
  const status = currentStatus(listing, now);
  if (status === 'sold' && soldAt) return days(soldAt, LISTING_RULES.soldVisibleDays);
  if (status === 'expired' && expiresAt) return days(expiresAt, LISTING_RULES.expiredKeptDays);
  return null;
}

/**
 * Whether anybody may open the listing. Decided by the clock, not by the hourly
 * job, so listings disappear on time.
 */
export function isPubliclyVisible(listing: LifecycleDates, now: Date): boolean {
  const status = currentStatus(listing, now);
  if (status !== 'sold') return status === 'active';
  const until = archiveDate(listing, now);
  return until !== null && until > now;
}

/** Renewing is possible from the reminder on, so a double tap cannot use up two renewals. */
export function renewableFrom(expiresAt: Date): Date {
  return days(expiresAt, -LISTING_RULES.remindDaysBefore);
}

/** When the next free bump is allowed; null = now. */
export function nextBumpAt(bumpedAt: Date | null, now: Date): Date | null {
  if (!bumpedAt) return null;
  const next = days(bumpedAt, LISTING_RULES.bumpEveryDays);
  return next > now ? next : null;
}
