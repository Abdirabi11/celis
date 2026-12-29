import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import { tryLockIndexWrites } from './index-lock.js';
import { ListingIndexer } from './listing-indexer.service.js';

export const OUTBOX_BATCH = 200;
export const MAX_ATTEMPTS = 8;
const KEEP_PROCESSED_DAYS = 7;

export interface DrainResult {
  /** Outbox rows taken. A full batch means there may be more. */
  taken: number;
  failed: number;
}

/** 5 s, 10 s, 20 s … at most an hour. */
export function retryDelayMs(attempts: number): number {
  return Math.min(5_000 * 2 ** (attempts - 1), 3_600_000);
}

/** Copies listing changes from the outbox to the search index (blueprint §3.1). */
@Injectable()
export class OutboxDrainer {
  private readonly logger = new Logger('OutboxDrainer');

  constructor(
    private readonly prisma: PrismaService,
    private readonly indexer: ListingIndexer,
  ) {}

  /**
   * One batch, oldest first. Rows are marked in the transaction that holds them,
   * after Meilisearch confirmed: a crash at any point only repeats work.
   *
   * Throws when Meilisearch is unavailable; the rows then stay as they are and
   * no attempt is counted, so an outage never turns into dead letters.
   */
  drain(): Promise<DrainResult> {
    return this.prisma.$transaction(
      async (tx) => {
        if (!(await tryLockIndexWrites(tx))) return { taken: 0, failed: 0 };
        const rows = await tx.$queryRaw<{ id: string; listingId: string; attempts: number }[]>`
          SELECT id, aggregate_id AS "listingId", attempts FROM outbox
          WHERE aggregate = 'listing' AND processed_at IS NULL AND dead_at IS NULL
            AND (next_attempt_at IS NULL OR next_attempt_at <= now())
          ORDER BY id LIMIT ${OUTBOX_BATCH}
          FOR UPDATE SKIP LOCKED`;
        const rejections = await this.indexer.sync(tx, [
          ...new Set(rows.map((row) => row.listingId)),
        ]);
        const errors = new Map(rejections.map(({ id, error }) => [id, error]));
        const failed = rows.filter((row) => errors.has(row.listingId));
        const now = new Date();
        if (rows.length > failed.length) {
          await tx.outbox.updateMany({
            where: {
              id: { in: rows.filter((row) => !errors.has(row.listingId)).map((row) => row.id) },
            },
            data: { processedAt: now, lastError: null },
          });
        }
        for (const row of failed) {
          const attempts = row.attempts + 1;
          const dead = attempts >= MAX_ATTEMPTS;
          const lastError = (errors.get(row.listingId) ?? '').slice(0, 1000);
          await tx.outbox.update({
            where: { id: row.id },
            data: {
              attempts,
              lastError,
              nextAttemptAt: new Date(now.getTime() + retryDelayMs(attempts)),
              ...(dead ? { deadAt: now } : {}),
            },
          });
          this.logger[dead ? 'error' : 'warn'](
            { outboxId: row.id, listingId: row.listingId, attempts, reason: lastError },
            dead ? 'Gave up indexing a listing' : 'The search index refused a listing',
          );
        }
        return { taken: rows.length, failed: failed.length };
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  }

  /** Processed rows are only useful for a while, for looking into problems. */
  async deleteOld(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - KEEP_PROCESSED_DAYS * 86_400_000);
    const { count } = await this.prisma.outbox.deleteMany({
      where: { processedAt: { lt: before } },
    });
    return count;
  }
}
