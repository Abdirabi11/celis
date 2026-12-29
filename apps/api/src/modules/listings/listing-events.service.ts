import { Injectable } from '@nestjs/common';

import { MODERATION_REASON_CODES } from '@celis/contracts';

import { TrustService } from '../trust/index.js';

import type { ListingStatus, Prisma } from '../../generated/prisma/client.js';

const isModerationReason = (reason: string | undefined): boolean =>
  (MODERATION_REASON_CODES as readonly (string | undefined)[]).includes(reason);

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
 *
 * Sales, rejections, removals and lifted rejections also update the seller's trust score.
 */
@Injectable()
export class ListingEventsService {
  constructor(private readonly trust: TrustService) {}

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
    await this.updateTrust(tx, changes);
  }

  private async updateTrust(tx: Prisma.TransactionClient, changes: StatusChange[]): Promise<void> {
    for (const { listingId, from, to, reason: why } of changes) {
      const reason =
        why === 'appeal_accepted'
          ? 'rejection_lifted'
          : to === 'removed' && isModerationReason(why)
            ? 'listing_removed'
            : to === 'sold'
              ? 'listing_sold'
              : to === 'rejected'
                ? 'listing_rejected'
                : from === 'rejected' && to === 'active'
                  ? 'rejection_lifted'
                  : null;
      if (reason === null) continue;
      const { sellerId } = await tx.listing.findUniqueOrThrow({
        where: { id: listingId },
        select: { sellerId: true },
      });
      await this.trust.recalculate(tx, sellerId, reason);
    }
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
