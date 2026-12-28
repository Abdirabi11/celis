import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { DELETED_USER_NAME } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { QUEUES } from '../../infra/queue/queue.module.js';
import { IdentityService, SessionService } from '../auth/index.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Queue } from 'bullmq';

/** BullMQ job on the media queue. The processor arrives with the media pipeline (Prompt 7). */
export const MEDIA_PURGE_JOB = 'media.purge';
export interface MediaPurgeJob {
  /** Purge every media row of this owner that has deleted_at set. */
  ownerId: string;
}

/**
 * Account deletion (blueprint §1.6). The user row stays, anonymised, because
 * listings, reports and the audit log refer to it. Deletion is immediate and
 * final: identities are removed, so there is nothing to restore by signing in.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger('AccountDeletion');

  constructor(
    private readonly prisma: PrismaService,
    private readonly identities: IdentityService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @InjectQueue(QUEUES.media) private readonly mediaQueue: Queue<MediaPurgeJob>,
  ) {}

  async delete(user: AuthenticatedUser, ip: string | undefined): Promise<void> {
    const now = new Date();
    const userId = user.id;
    const mediaCount = await this.prisma.$transaction(
      async (tx) => {
        // First: takes the locks that keep sign-ins and links out (see IdentityService).
        await this.identities.eraseForUser(tx, userId);
        await this.sessions.eraseForUser(tx, userId, now);
        const listings = await this.removeListings(tx, userId, now);
        await this.eraseActivity(tx, userId);
        const media = await tx.media.updateMany({
          where: { ownerId: userId, deletedAt: null },
          data: { deletedAt: now },
        });
        await tx.user.update({
          where: { id: userId },
          data: {
            displayName: DELETED_USER_NAME,
            avatarMediaId: null,
            defaultCityId: null,
            lastActiveAt: null,
            role: 'user',
            status: 'deleted',
            deletedAt: now,
          },
        });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.accountDeleted,
            actorId: userId,
            entity: 'user',
            entityId: userId,
            diff: { listingsRemoved: listings, mediaMarked: media.count },
            ip: ip ?? null,
          },
          tx,
        );
        return media.count;
      },
      { timeout: 20_000 },
    );
    if (mediaCount > 0) await this.queueMediaPurge(userId);
  }

  /**
   * Removes every listing that is not removed yet, not only active ones: drafts
   * and sold listings hold the seller's text and photos too.
   * TODO(Prompt 8): move into the listings module once it owns status changes.
   */
  private async removeListings(
    tx: Prisma.TransactionClient,
    userId: string,
    now: Date,
  ): Promise<number> {
    const listings = await tx.listing.findMany({
      where: { sellerId: userId, status: { not: 'removed' } },
      select: { id: true, status: true },
    });
    // All listings, including ones removed earlier: strip location hints and contact options.
    await tx.listing.updateMany({
      where: { sellerId: userId },
      data: {
        status: 'removed',
        landmarkText: null,
        contactPrefs: { call: false, whatsapp: false, chat: false },
      },
    });
    await tx.listing.updateMany({
      where: { sellerId: userId, deletedAt: null },
      data: { deletedAt: now },
    });
    await tx.listingStatusHistory.createMany({
      data: listings.map((listing) => ({
        listingId: listing.id,
        fromStatus: listing.status,
        toStatus: 'removed' as const,
        actorId: userId,
        reason: 'account_deleted',
      })),
    });
    // Takes them out of the search index (indexer: Prompt 9).
    await tx.outbox.createMany({
      data: listings.map((listing) => ({
        aggregate: 'listing',
        aggregateId: listing.id,
        event: 'listing.removed',
        payload: { listingId: listing.id, reason: 'account_deleted' },
      })),
    });
    return listings.length;
  }

  private async eraseActivity(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$executeRaw`
      UPDATE listings SET favorite_count = GREATEST(favorite_count - 1, 0)
      WHERE id IN (SELECT listing_id FROM favorites WHERE user_id = ${userId}::uuid)`;
    await tx.favorite.deleteMany({ where: { userId } });
    await tx.savedSearch.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.pushToken.deleteMany({ where: { userId } });
    await tx.userVerification.deleteMany({ where: { userId } });
    await tx.block.deleteMany({ where: { blockerId: userId } });
    // Abuse signals stay with the device but no longer point at the person.
    await tx.deviceFingerprint.updateMany({ where: { userId }, data: { userId: null } });
  }

  private async queueMediaPurge(userId: string): Promise<void> {
    try {
      await this.mediaQueue.add(
        MEDIA_PURGE_JOB,
        { ownerId: userId },
        {
          jobId: `purge-${userId}`,
          attempts: 5,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: true,
        },
      );
    } catch (error) {
      // The account is already deleted; media.deleted_at still marks the files for a later sweep.
      this.logger.error({ err: error, userId }, 'Could not queue the media purge');
    }
  }
}
