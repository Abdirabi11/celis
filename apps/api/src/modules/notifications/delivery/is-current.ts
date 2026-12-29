import type { NotificationContent } from '@celis/contracts';

import { effectiveStatus } from '../../../common/auth/user-status.js';

import type { ListingStatus, User } from '../../../generated/prisma/client.js';

const EXPECTED_STATUS: Partial<Record<NotificationContent['type'], ListingStatus>> = {
  listing_approved: 'active',
  listing_rejected: 'rejected',
  listing_expiring: 'active',
  listing_expired: 'expired',
  listing_auto_hidden: 'pending_review',
};

/** Messages wait for the morning or for a retry. Is this one still true? */
export function isCurrent(
  content: NotificationContent,
  user: Pick<User, 'status' | 'statusUntil'>,
  listing: { status: ListingStatus; expiresAt: Date | null } | null,
  now: Date,
): boolean {
  const status = effectiveStatus(user, now);
  if (status === 'deleted') return false;
  switch (content.type) {
    case 'account_banned':
      return status === 'banned';
    case 'account_restricted':
      return status === content.kind;
    case 'account_restored':
      return status === 'active';
    default: {
      const expected = EXPECTED_STATUS[content.type];
      if (expected === undefined) return true;
      if (listing?.status !== expected) return false;
      // Renewed meanwhile.
      return (
        content.type !== 'listing_expiring' ||
        (listing.expiresAt?.getTime() === Date.parse(content.expiresAt) && listing.expiresAt > now)
      );
    }
  }
}
