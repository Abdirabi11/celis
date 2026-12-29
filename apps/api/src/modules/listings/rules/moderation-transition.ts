import type { ListingDecision } from '@celis/contracts';

import type { ListingStatus } from '../../../generated/prisma/client.js';

export interface DecidedListing {
  /** By the clock: see currentStatus. */
  status: ListingStatus;
  /** Removed by the seller, not by us. */
  isDeletedBySeller: boolean;
  /** Something, for example a report, is waiting for a decision. */
  hasOpenCase: boolean;
}

/**
 * The status after a moderator's decision; null: not possible.
 *
 * "approve" means "nothing is wrong with it": it puts a waiting listing online
 * and leaves every other one as it is. A refused listing comes back only through
 * an appeal, because another moderator has to look at it.
 */
export function transition(
  decision: ListingDecision,
  { status, isDeletedBySeller, hasOpenCase }: DecidedListing,
): ListingStatus | null {
  // Reports outlive the listing, so that deleting it does not hide a scam.
  if (status === 'removed') {
    return isDeletedBySeller && hasOpenCase && decision !== 'reject' ? 'removed' : null;
  }
  if (status === 'draft') return null;
  switch (decision) {
    case 'approve':
      if (status === 'pending_review') return 'active';
      return status === 'rejected' ? null : status;
    case 'reject':
      if (status === 'sold') return null;
      return status !== 'rejected' || hasOpenCase ? 'rejected' : null;
    case 'remove':
      return 'removed';
  }
}
