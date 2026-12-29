import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { ListingDecision, ModerationReasonCode } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { CategoriesService, listingExpiresAt } from '../categories/index.js';

import { ListingEventsService } from './listing-events.service.js';
import { listingNotFound } from './listing-queries.service.js';
import { currentStatus } from './rules/lifecycle.js';
import { transition } from './rules/moderation-transition.js';

import type { Listing, ListingStatus, Prisma, User } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

export type LockedListing = Listing & { seller: User };

/** Only for a category that takes no listings any more. */
const DEFAULT_TTL_DAYS = 30;

/** Reasons in listings.status_reason that are the seller's own doing. */
const BY_SELLER = ['deleted_by_seller', 'account_deleted'];

/** What moderators do to listings. Who may do it, strikes and cases: modules/admin. */
@Injectable()
export class ListingModerationService {
  constructor(
    private readonly categories: CategoriesService,
    private readonly events: ListingEventsService,
  ) {}

  /** Locks the seller, then the listing, like everything that changes listings. */
  async lock(tx: Tx, id: string): Promise<LockedListing> {
    const found = await tx.listing.findUnique({ where: { id }, select: { sellerId: true } });
    if (!found) throw listingNotFound();
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${found.sellerId}::uuid FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM listings WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    return tx.listing.findUniqueOrThrow({ where: { id }, include: { seller: true } });
  }

  /** Returns the status afterwards. */
  async decide(
    tx: Tx,
    listing: LockedListing,
    input: {
      decision: ListingDecision;
      reasonCode?: ModerationReasonCode | undefined;
      actorId: string;
      hasOpenCase: boolean;
      now: Date;
    },
  ): Promise<ListingStatus> {
    const { decision, reasonCode, actorId, hasOpenCase, now } = input;
    const status = currentStatus(listing, now);
    const to = transition(decision, {
      status,
      isDeletedBySeller: BY_SELLER.includes(listing.statusReason ?? ''),
      hasOpenCase,
    });
    if (to === null) {
      throw new AppError(
        ERROR_CODES.LISTING_STATE_INVALID,
        `This is not possible while the listing is "${status}"`,
        { details: { status } },
      );
    }
    if (decision === 'approve') {
      if (status === 'pending_review') await this.putOnline(tx, listing, { actorId, now });
      return to;
    }
    // Already refused, and refused again because of a report: nothing changes for the seller.
    if (to === status && decision === 'reject') return to;
    await this.set(tx, listing, { to, reason: reasonCode ?? 'other', actorId });
    return to;
  }

  /** An appeal was accepted: back to where the listing was before the decision. */
  async restore(
    tx: Tx,
    listing: LockedListing,
    { decisionId, actorId, now }: { decisionId: string; actorId: string; now: Date },
  ): Promise<void> {
    const decision = await tx.listingStatusHistory.findUniqueOrThrow({
      where: { id: decisionId },
    });
    const before = decision.fromStatus;
    if (before === 'sold' || before === 'expired' || before === 'removed') {
      const reason = before === 'removed' ? 'deleted_by_seller' : null;
      await tx.listing.update({
        where: { id: listing.id },
        data: { status: before, statusReason: reason },
      });
      await this.events.statusChanged(tx, [
        {
          listingId: listing.id,
          from: listing.status,
          to: before,
          actorId,
          reason: 'appeal_accepted',
        },
      ]);
      return;
    }
    await this.putOnline(tx, listing, { actorId, now, reason: 'appeal_accepted' });
  }

  private async putOnline(
    tx: Tx,
    listing: LockedListing,
    { actorId, now, reason }: { actorId: string; now: Date; reason?: string },
  ): Promise<void> {
    const category = await this.categories.findForListing(tx, listing.categoryId);
    const { expiresAt } = listing;
    // The time in review does not count, if it used up the listing's own.
    const fresh = category
      ? listingExpiresAt(category.rules, now)
      : new Date(now.getTime() + DEFAULT_TTL_DAYS * 86_400_000);
    await tx.listing.update({
      where: { id: listing.id },
      data: {
        status: 'active',
        statusReason: null,
        contactInfoRemoved: false,
        publishedAt: listing.publishedAt ?? now,
        expiresAt: expiresAt && expiresAt > now ? expiresAt : fresh,
      },
    });
    await this.events.statusChanged(tx, [
      {
        listingId: listing.id,
        from: listing.status,
        to: 'active',
        actorId,
        reason: reason ?? 'approved',
      },
    ]);
  }

  private async set(
    tx: Tx,
    listing: LockedListing,
    { to, reason, actorId }: { to: ListingStatus; reason: string; actorId: string },
  ): Promise<void> {
    await tx.listing.update({
      where: { id: listing.id },
      data: { status: to, statusReason: reason },
    });
    await this.events.statusChanged(tx, [
      { listingId: listing.id, from: listing.status, to, actorId, reason },
    ]);
  }
}
