import { NotificationContentSchema, STRIKE_RULES } from '@celis/contracts';
import type { NotificationChannel, NotificationContent } from '@celis/contracts';

import type { NotificationEvent } from '../../../common/events/notification-events.js';
import type { Prisma } from '../../../generated/prisma/client.js';

export interface ListingFacts {
  title: string;
  canRenew: boolean;
}

export interface EventMessage {
  content: NotificationContent;
  channels?: NotificationChannel[];
}

/**
 * The message for an event. null: another message covers it, or its listing is gone.
 * Throws for an unknown event or a payload with missing fields.
 */
export function messageFor(
  event: string,
  payload: Prisma.JsonObject,
  listing: ListingFacts | null,
): EventMessage | null {
  const { userId: _userId, ...facts } = payload;
  const reasonCode = facts.reasonCode ?? 'other';
  const parse = (content: { type: NotificationContent['type'] } & Record<string, unknown>) => ({
    content: NotificationContentSchema.parse(content),
  });
  const aboutListing = (type: NotificationContent['type'], extra: object = {}) =>
    listing && parse({ type, listingId: facts.listingId, title: listing.title, ...extra });

  switch (event as NotificationEvent) {
    case 'account.welcome':
      return parse({ type: 'welcome' });
    case 'account.limited':
      if (facts.origin === 'strikes') return null;
      return parse({ type: 'account_restricted', kind: 'limited', reasonCode, until: facts.until });
    case 'account.suspended':
      return parse({
        type: 'account_restricted',
        kind: 'suspended',
        reasonCode,
        until: facts.until,
      });
    case 'account.banned':
      return parse({ type: 'account_banned', reasonCode });
    case 'account.restored':
      return parse({ type: 'account_restored' });
    case 'listing.approved':
      return aboutListing('listing_approved');
    case 'listing.rejected': {
      const message = aboutListing('listing_rejected', { reasonCode });
      return message && facts.automatic === true ? { ...message, channels: ['in_app'] } : message;
    }
    case 'listing.removed':
      // The last strike bans the account, and that message says it all.
      if (Number(facts.strikes) >= STRIKE_RULES.banAt) return null;
      return aboutListing('account_strike', { reasonCode, strikes: facts.strikes });
    case 'listing.auto_hidden':
      return aboutListing('listing_auto_hidden');
    case 'listing.expires_soon':
      return aboutListing('listing_expiring', {
        expiresAt: facts.expiresAt,
        canRenew: listing?.canRenew,
      });
    case 'listing.expired':
      return aboutListing('listing_expired', { canRenew: listing?.canRenew });
    case 'appeal.accepted':
    case 'appeal.rejected':
      return parse({
        type: 'appeal_decided',
        outcome: event === 'appeal.accepted' ? 'accepted' : 'rejected',
        listingId: facts.listingId ?? null,
      });
    case 'report.resolved':
      return parse({ type: 'report_resolved', reportId: facts.reportId, outcome: facts.outcome });
    default:
      throw new Error(`Unknown notification event: ${event}`);
  }
}
