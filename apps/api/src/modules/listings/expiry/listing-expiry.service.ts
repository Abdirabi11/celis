import { Injectable, Logger } from '@nestjs/common';

import { LISTING_RULES } from '@celis/contracts';

import { queueNotifications } from '../../../common/events/notification-events.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { ListingEventsService } from '../listing-events.service.js';

import type { ListingStatus, Prisma } from '../../../generated/prisma/client.js';

const DAY_MS = 86_400_000;
const BATCH = 200;
/** Long enough for any retry of a request. */
const IDEMPOTENCY_KEY_DAYS = 2;

export interface ExpiryResult {
  reminded: number;
  expired: number;
  archived: number;
}

interface Row {
  id: string;
  sellerId: string;
  status: ListingStatus;
  expiresAt: Date | null;
}

/** Time-driven status changes (blueprint §4.2). Every step is safe to repeat or interrupt. */
@Injectable()
export class ListingExpiryService {
  private readonly logger = new Logger('ListingExpiry');

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ListingEventsService,
  ) {}

  async run(now = new Date()): Promise<ExpiryResult> {
    const before = (days: number) => new Date(now.getTime() - days * DAY_MS);
    const remindUntil = before(-LISTING_RULES.remindDaysBefore);

    const reminded = await this.sweep(
      (tx) => tx.$queryRaw`
        SELECT id, seller_id AS "sellerId", status, expires_at AS "expiresAt" FROM listings
        WHERE status = 'active' AND expires_at > ${now} AND expires_at <= ${remindUntil}
          AND expiry_reminded_at IS NULL
        ORDER BY id LIMIT ${BATCH} FOR NO KEY UPDATE SKIP LOCKED`,
      async (tx, rows, ids) => {
        await tx.listing.updateMany({ where: ids, data: { expiryRemindedAt: now } });
        await queueNotifications(
          tx,
          'listing.expires_soon',
          rows.map(({ id, sellerId, expiresAt }) => ({
            userId: sellerId,
            listingId: id,
            expiresAt: (expiresAt ?? now).toISOString(),
          })),
        );
      },
    );

    const expired = await this.sweep(
      (tx) => tx.$queryRaw`
        SELECT id, seller_id AS "sellerId", status, expires_at AS "expiresAt" FROM listings
        WHERE status = 'active' AND expires_at <= ${now}
        ORDER BY id LIMIT ${BATCH} FOR NO KEY UPDATE SKIP LOCKED`,
      async (tx, rows, ids) => {
        await tx.listing.updateMany({ where: ids, data: { status: 'expired' } });
        await this.events.statusChanged(
          tx,
          rows.map(({ id }) => ({
            listingId: id,
            from: 'active',
            to: 'expired',
            actorId: null,
            reason: 'ttl_reached',
          })),
        );
        await queueNotifications(
          tx,
          'listing.expired',
          rows.map(({ id, sellerId }) => ({ userId: sellerId, listingId: id })),
        );
      },
    );

    const archived = await this.sweep(
      (tx) => tx.$queryRaw`
        SELECT id, seller_id AS "sellerId", status, expires_at AS "expiresAt" FROM listings
        WHERE archived_at IS NULL AND (
          (status = 'sold' AND sold_at <= ${before(LISTING_RULES.soldVisibleDays)})
          OR (status = 'expired' AND expires_at <= ${before(LISTING_RULES.expiredKeptDays)}))
        ORDER BY id LIMIT ${BATCH} FOR NO KEY UPDATE SKIP LOCKED`,
      async (tx, rows, ids) => {
        await tx.listing.updateMany({ where: ids, data: { archivedAt: now } });
        await this.events.changed(tx, 'archived', rows);
      },
    );

    await this.prisma.idempotencyKey.deleteMany({
      where: { createdAt: { lt: before(IDEMPOTENCY_KEY_DAYS) } },
    });
    const result = { reminded, expired, archived };
    this.logger.log(result, 'Listing expiry finished');
    return result;
  }

  /**
   * Batch by batch, each in its own transaction. Rows somebody is editing right
   * now are skipped; the next run finds them.
   */
  private async sweep(
    select: (tx: Prisma.TransactionClient) => Promise<Row[]>,
    apply: (
      tx: Prisma.TransactionClient,
      rows: Row[],
      ids: { id: { in: string[] } },
    ) => Promise<void>,
  ): Promise<number> {
    let total = 0;
    for (;;) {
      const count = await this.prisma.$transaction(async (tx) => {
        const rows = await select(tx);
        if (rows.length > 0) await apply(tx, rows, { id: { in: rows.map((row) => row.id) } });
        return rows.length;
      });
      total += count;
      if (count < BATCH) return total;
    }
  }
}
