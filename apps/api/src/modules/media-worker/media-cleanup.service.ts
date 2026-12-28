import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { QUEUES } from '../../infra/queue/queue.module.js';
import { ObjectStorage } from '../../infra/storage/object-storage.js';
import { MEDIA_JOBS, mediaProcessJobOptions, variantPrefix } from '../media/index.js';

import type { MediaProcessJob } from '../media/index.js';
import type { Queue } from 'bullmq';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const ORPHAN_AFTER_MS = 24 * HOUR;
export const ORIGINAL_RETENTION_MS = 90 * DAY;
const STUCK_AFTER_MS = 30 * MINUTE;
/** Longer than an upload URL lives: until then a late PUT could bring a deleted file back. */
const PURGE_FINAL_AFTER_MS = 15 * MINUTE;
const BATCH = 200;

/** Not attached to anything. */
const UNATTACHED = Prisma.sql`
  NOT EXISTS (SELECT 1 FROM listing_media lm WHERE lm.media_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_media_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM user_verifications v WHERE v.document_media_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_id = m.id)`;

/** A moderator still has to look at it. */
const NO_OPEN_CASE = Prisma.sql`
  NOT EXISTS (
    SELECT 1 FROM moderation_cases c
    WHERE c.target_type = 'media' AND c.target_id = m.id AND c.decided_at IS NULL)`;

export interface CleanupResult {
  requeued: number;
  orphans: number;
  originals: number;
  purged: number;
  failed: number;
}

/** Lifecycle of stored files (blueprint §3.4 step 9). Every step is safe to repeat or interrupt. */
@Injectable()
export class MediaCleanupService {
  private readonly logger = new Logger('MediaCleanup');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStorage,
    @InjectQueue(QUEUES.media) private readonly queue: Queue<MediaProcessJob>,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const requeued = await this.requeueStuck(now);
    const orphans = await this.markOrphans(now);
    const originals = await this.purgeOldOriginals(now);
    const deleted = await this.purgeDeleted({}, now);
    const result = {
      requeued,
      orphans,
      originals: originals.done,
      purged: deleted.done,
      failed: originals.failed + deleted.failed,
    };
    this.logger.log(result, 'Media cleanup finished');
    return result;
  }

  /** Deletes the files of soft-deleted media: of one owner (account deletion) or everybody's. */
  async purgeDeleted(
    filter: { ownerId?: string },
    now = new Date(),
  ): Promise<{ done: number; failed: number }> {
    const finalBefore = new Date(now.getTime() - PURGE_FINAL_AFTER_MS);
    return this.forEachBatch(
      (after) =>
        this.prisma.media.findMany({
          where: {
            ...filter,
            deletedAt: { not: null },
            purgedAt: null,
            ...(after === undefined ? {} : { id: { gt: after } }),
          },
          orderBy: { id: 'asc' },
          take: BATCH,
        }),
      async (media) => {
        await this.storage.deleteOriginal(media.storageKeyOriginal);
        await this.storage.deletePublicPrefix(variantPrefix(media.id));
        const isFinal = media.deletedAt !== null && media.deletedAt < finalBefore;
        await this.prisma.media.update({
          where: { id: media.id },
          data: {
            variants: Prisma.DbNull,
            blurhash: null,
            sha256: null,
            // Not final yet: the next sweep deletes once more, then sets it.
            ...(isFinal ? { purgedAt: now } : {}),
          },
        });
      },
    );
  }

  /** "processing" for too long: the job was lost, or failed on every attempt (storage outage). */
  private async requeueStuck(now: Date): Promise<number> {
    const stuck = await this.prisma.media.findMany({
      where: {
        status: 'processing',
        deletedAt: null,
        updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) },
      },
      select: { id: true },
      take: BATCH,
    });
    for (const { id } of stuck) {
      await this.queue.add(MEDIA_JOBS.process, { mediaId: id }, mediaProcessJobOptions(id));
    }
    return stuck.length;
  }

  /** Uploads nobody used within 24 hours. Marks them deleted; purgeDeleted removes the files. */
  private async markOrphans(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - ORPHAN_AFTER_MS);
    let total = 0;
    for (;;) {
      const [locked, marked] = await this.prisma.$transaction(async (tx) => {
        // Rows being attached right now are share-locked (MediaService.lockAttachable): skip them.
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT m.id FROM media m
          WHERE m.deleted_at IS NULL AND m.kind IN ('listing', 'avatar')
            AND m.updated_at < ${cutoff} AND ${UNATTACHED} AND ${NO_OPEN_CASE}
          ORDER BY m.id LIMIT ${BATCH}
          FOR UPDATE OF m SKIP LOCKED`;
        // Asked again with the lock held: one may have been attached just before it.
        const count = await tx.$executeRaw`
          UPDATE media m SET deleted_at = ${now}, updated_at = ${now}
          WHERE m.id = ANY(${rows.map((row) => row.id)}::uuid[]) AND ${UNATTACHED}`;
        return [rows.length, count];
      });
      total += marked;
      if (locked < BATCH || marked === 0) return total;
    }
  }

  /**
   * Originals are kept 90 days after every listing using them was removed or
   * expired. The variants stay, so an expired listing can still be renewed.
   */
  private async purgeOldOriginals(now: Date): Promise<{ done: number; failed: number }> {
    const cutoff = new Date(now.getTime() - ORIGINAL_RETENTION_MS);
    return this.forEachBatch(
      (after) =>
        this.prisma.$queryRaw<{ id: string; key: string }[]>`
          SELECT m.id, m.storage_key_original AS key FROM media m
          WHERE m.kind = 'listing' AND m.deleted_at IS NULL AND m.original_purged_at IS NULL
            AND (${after ?? null}::uuid IS NULL OR m.id > ${after ?? null}::uuid)
            AND m.created_at < ${cutoff}
            AND EXISTS (SELECT 1 FROM listing_media lm WHERE lm.media_id = m.id)
            AND NOT EXISTS (
              SELECT 1 FROM listing_media lm JOIN listings l ON l.id = lm.listing_id
              WHERE lm.media_id = m.id AND NOT (
                (l.status = 'removed' AND COALESCE(l.deleted_at, l.updated_at) < ${cutoff})
                OR (l.status = 'expired' AND COALESCE(l.expires_at, l.updated_at) < ${cutoff})))
            AND ${NO_OPEN_CASE}
          ORDER BY m.id LIMIT ${BATCH}`,
      async ({ id, key }) => {
        await this.storage.deleteOriginal(key);
        await this.prisma.media.update({ where: { id }, data: { originalPurgedAt: now } });
      },
    );
  }

  /** Walks rows in ID order. One failing file is logged and left for the next run. */
  private async forEachBatch<T extends { id: string }>(
    load: (after: string | undefined) => Promise<T[]>,
    handle: (row: T) => Promise<void>,
  ): Promise<{ done: number; failed: number }> {
    let after: string | undefined;
    let done = 0;
    let failed = 0;
    for (;;) {
      const rows = await load(after);
      for (const row of rows) {
        try {
          await handle(row);
          done += 1;
        } catch (error) {
          failed += 1;
          this.logger.error({ err: error, mediaId: row.id }, 'Could not delete media files');
        }
      }
      after = rows.at(-1)?.id;
      if (rows.length < BATCH) return { done, failed };
    }
  }
}
