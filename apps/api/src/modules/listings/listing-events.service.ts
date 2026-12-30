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

/**
 * Writes status history and outbox rows. Always inside the transaction that
 * changes the listing, so both happen or neither does.
 *
 * The outbox rows are for the search index. Messages to people: queueNotifications().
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

  /**
   * After a change of categories: search documents contain their names, their position
   * in the tree and the filterable attributes. `key`: only listings with this attribute.
   */
  async catalogChanged(
    tx: Prisma.TransactionClient,
    categoryIds: string[],
    key?: string,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO outbox (id, aggregate, aggregate_id, event, payload, updated_at)
      SELECT gen_random_uuid(), 'listing', id, 'listing.catalog_changed',
             jsonb_build_object('listingId', id, 'status', status), now()
      FROM listings
      WHERE status = 'active' AND category_id = ANY(${categoryIds}::uuid[])
        AND (${key ?? null}::text IS NULL OR jsonb_exists(attributes, ${key ?? null}::text))`;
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
}
