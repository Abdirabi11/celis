import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { DELETED_USER_NAME } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { QUEUES } from '../../infra/queue/queue.module.js';
import { IdentityService, SessionService } from '../auth/index.js';
import { ListingsService } from '../listings/index.js';
import { MEDIA_JOBS } from '../media/index.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { MediaPurgeJob } from '../media/index.js';
import type { Queue } from 'bullmq';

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
    private readonly listings: ListingsService,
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
        const listings = await this.listings.removeAllOf(tx, userId, now);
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
            statusUntil: null,
            statusReason: null,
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

  private async eraseActivity(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$executeRaw`
      UPDATE listings SET favorite_count = GREATEST(favorite_count - 1, 0)
      WHERE id IN (SELECT listing_id FROM favorites WHERE user_id = ${userId}::uuid)`;
    await tx.favorite.deleteMany({ where: { userId } });
    await tx.savedSearch.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.notificationPreference.deleteMany({ where: { userId } });
    await tx.pushToken.deleteMany({ where: { userId } });
    await tx.userVerification.deleteMany({ where: { userId } });
    await tx.staffTotp.deleteMany({ where: { userId } });
    await tx.block.deleteMany({ where: { blockerId: userId } });
    // Abuse signals stay with the device but no longer point at the person.
    await tx.deviceFingerprint.updateMany({ where: { userId }, data: { userId: null } });
  }

  private async queueMediaPurge(userId: string): Promise<void> {
    try {
      await this.mediaQueue.add(
        MEDIA_JOBS.purge,
        { ownerId: userId },
        {
          jobId: `purge-${userId}`,
          attempts: 5,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } catch (error) {
      // The account is already deleted; media.deleted_at still marks the files for the hourly sweep.
      this.logger.error({ err: error, userId }, 'Could not queue the media purge');
    }
  }
}
