import type { ListingDecision, ListingReview, ListingStatus } from '@celis/contracts';

export interface ReviewView extends ListingReview {
  names: {
    category: string;
    city: string;
    district: string | null;
    attributes: { key: string; label: string; text: string }[];
  };
}

/**
 * Which decisions the API will accept (its rules/moderation-transition.ts), so that the page
 * offers no others.
 */
export function allowedDecisions(status: ListingStatus, hasOpenCase: boolean): ListingDecision[] {
  switch (status) {
    case 'pending_review':
      return ['approve', 'reject', 'remove'];
    case 'active':
    case 'expired':
      return hasOpenCase ? ['approve', 'reject', 'remove'] : ['reject', 'remove'];
    case 'sold':
      return hasOpenCase ? ['approve', 'remove'] : ['remove'];
    case 'rejected':
      return hasOpenCase ? ['reject', 'remove'] : ['remove'];
    // By the seller, while a report about it is open.
    case 'removed':
      return hasOpenCase ? ['approve', 'remove'] : [];
    case 'draft':
      return [];
  }
}
