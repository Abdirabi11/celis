import type { TrustTier } from '@celis/contracts';

import type { ModerationSource } from '../../../generated/prisma/client.js';

/** Why a listing waits for a moderator. Stored in the status history and the moderation case. */
export type ReviewReason =
  | 'copied_photo'
  | 'linked_account'
  | 'suspicious_term'
  | 'contact_info'
  | 'restricted_category'
  | 'category_changed'
  | 'new_seller';

/** Order = importance: the first reason that applies sets the case's source and priority. */
const REVIEW: Record<ReviewReason, { source: ModerationSource; priority: number }> = {
  copied_photo: { source: 'auto', priority: 70 },
  linked_account: { source: 'auto', priority: 65 },
  suspicious_term: { source: 'keyword', priority: 60 },
  contact_info: { source: 'keyword', priority: 50 },
  restricted_category: { source: 'auto', priority: 40 },
  category_changed: { source: 'auto', priority: 30 },
  new_seller: { source: 'new_user', priority: 10 },
};

/** What the automatic checks found out about one listing. */
export interface ListingFindings {
  trustTier: TrustTier;
  hasBlockedTerm: boolean;
  hasSuspiciousTerm: boolean;
  contactInfoRemoved: boolean;
  /** The category asks for review at this price (blueprint §4.1 "Restricted"). */
  categoryNeedsReview: boolean;
  /** Category changed after publishing. */
  categoryChanged: boolean;
  /** Another seller's live listing has the same photo. */
  hasCopiedPhoto: boolean;
  /** An account used on the same device has a near-identical live listing. */
  hasLinkedDuplicate: boolean;
}

export type RoutingDecision =
  | { status: 'active' }
  | { status: 'rejected'; reason: 'prohibited_item' }
  | {
      status: 'pending_review';
      reasons: [ReviewReason, ...ReviewReason[]];
      source: ModerationSource;
      priority: number;
    };

/**
 * Blueprint §4.6 step 3: hard violation → rejected; new seller, restricted
 * category or any flag → review; otherwise → online at once.
 */
export function routeListing(findings: ListingFindings): RoutingDecision {
  if (findings.hasBlockedTerm) return { status: 'rejected', reason: 'prohibited_item' };
  const applies: Record<ReviewReason, boolean> = {
    copied_photo: findings.hasCopiedPhoto,
    linked_account: findings.hasLinkedDuplicate,
    suspicious_term: findings.hasSuspiciousTerm,
    contact_info: findings.contactInfoRemoved,
    restricted_category: findings.categoryNeedsReview,
    category_changed: findings.categoryChanged,
    new_seller: findings.trustTier === 'new',
  };
  const [first, ...others] = (Object.keys(REVIEW) as ReviewReason[]).filter(
    (reason) => applies[reason],
  );
  if (first === undefined) return { status: 'active' };
  return { status: 'pending_review', reasons: [first, ...others], ...REVIEW[first] };
}
