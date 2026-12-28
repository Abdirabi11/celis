import { Injectable } from '@nestjs/common';

import type { ListingStatus, Prisma } from '../../generated/prisma/client.js';

export interface StatusChange {
  listingId: string;
  from: ListingStatus | null;
  to: ListingStatus;
  /** null: a background job. */
  actorId: string | null;
  reason?: string;
}

/** Changes that keep the status. */
export type ListingEvent = 'updated' | 'renewed' | 'bumped' | 'archived';

/** Messages to the seller. Delivery: Prompt 12. */
export type SellerReminder = 'listing.expires_soon' | 'listing.expired';

/**
 * Writes status history and outbox rows. Always inside the transaction that
 * changes the listing, so both happen or neither does.
 *
 * Outbox rows with aggregate `listing` are for the search index (Prompt 9),
 * rows with aggregate `notification` for the notification service (Prompt 12).
 */
@Injectable()
export class ListingEventsService {
  async statusChanged(tx: Prisma.TransactionClient, changes: StatusChange[]): Promise<void> {
    if (changes.length === 0) return;
    await tx.listingStatusHistory.createMany({
      data: changes.map(({ listingId, from, to, actorId, reason }) => ({
        listingId,
        fromStatus: from,
        toStatus: to,
        actorId,
        reason: reason ?? null,
      })),
    });
    await tx.outbox.createMany({
      data: changes.map(({ listingId, from, to, reason }) => ({
        aggregate: 'listing',
        aggregateId: listingId,
        event: from === null ? 'listing.created' : `listing.${to}`,
        payload: { listingId, status: to, ...(reason === undefined ? {} : { reason }) },
      })),
    });
  }

  async changed(
    tx: Prisma.TransactionClient,
    event: ListingEvent,
    listings: { id: string; status: ListingStatus }[],
  ): Promise<void> {
    if (listings.length === 0) return;
    await tx.outbox.createMany({
      data: listings.map(({ id, status }) => ({
        aggregate: 'listing',
        aggregateId: id,
        event: `listing.${event}`,
        payload: { listingId: id, status },
      })),
    });
  }

  async remindSellers(
    tx: Prisma.TransactionClient,
    event: SellerReminder,
    listings: { id: string; sellerId: string; expiresAt: Date | null }[],
  ): Promise<void> {
    if (listings.length === 0) return;
    await tx.outbox.createMany({
      data: listings.map(({ id, sellerId, expiresAt }) => ({
        aggregate: 'notification',
        aggregateId: id,
        event,
        payload: { listingId: id, userId: sellerId, expiresAt: expiresAt?.toISOString() ?? null },
      })),
    });
  }
}
