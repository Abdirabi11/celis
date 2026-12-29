import type { ModerationReasonCode } from '@celis/contracts';

import type { Prisma } from '../../generated/prisma/client.js';

/**
 * What happened, for people who should hear about it. modules/notifications turns
 * each event into a message and decides about language, channels and time.
 * Names are stored in the outbox: add new ones, never rename.
 */
export interface NotificationEvents {
  'account.welcome': object;
  /** origin "strikes": the message about the strike says it already. */
  'account.limited': Restriction;
  'account.suspended': Restriction;
  'account.banned': { reasonCode?: ModerationReasonCode | undefined };
  'account.restored': object;
  'listing.approved': { listingId: string };
  /** automatic: the seller has just seen the reason on the screen. */
  'listing.rejected': { listingId: string; reasonCode: ModerationReasonCode; automatic?: boolean };
  /** By a moderator: a strike. */
  'listing.removed': { listingId: string; reasonCode: ModerationReasonCode; strikes: number };
  'listing.auto_hidden': { listingId: string };
  'listing.expires_soon': { listingId: string; expiresAt: string };
  'listing.expired': { listingId: string };
  'appeal.accepted': { listingId: string | null };
  'appeal.rejected': { listingId: string | null };
  /** For the person who reported. */
  'report.resolved': { reportId: string; outcome: 'actioned' | 'dismissed' };
}

interface Restriction {
  until: string | null;
  reasonCode?: ModerationReasonCode | undefined;
  origin: 'strikes' | 'staff';
}

export type NotificationEvent = keyof NotificationEvents;

/**
 * Writes events to the outbox, in the transaction of the change itself: no
 * message without the change, no change without the message. Never put notes of
 * moderators or facts about other people in a payload.
 */
export async function queueNotifications<E extends NotificationEvent>(
  tx: Pick<Prisma.TransactionClient, 'outbox'>,
  event: E,
  messages: (NotificationEvents[E] & { userId: string })[],
): Promise<void> {
  if (messages.length === 0) return;
  await tx.outbox.createMany({
    data: messages.map((payload) => ({
      aggregate: 'notification',
      aggregateId: payload.userId,
      event,
      payload: payload as unknown as Prisma.InputJsonObject,
    })),
  });
}
