import { Injectable, Logger } from '@nestjs/common';

import { LISTING_RULES } from '@celis/contracts';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { messageFor } from '../core/from-event.js';
import { NotificationService } from '../core/notification.service.js';

import type { Prisma } from '../../../generated/prisma/client.js';
import type { ListingFacts } from '../core/from-event.js';

export const RELAY_BATCH = 50;
const MAX_ATTEMPTS = 8;
/** Older news go to the app only, for example after a long outage. */
const FRESH_MS = 3 * 86_400_000;

interface EventRow {
  id: string;
  event: string;
  payload: Prisma.JsonObject & { userId: string };
  attempts: number;
  createdAt: Date;
}

/** Turns outbox events (queueNotifications) into notifications. */
@Injectable()
export class NotificationRelay {
  private readonly logger = new Logger('NotificationRelay');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * One batch, oldest first. Returns how many rows it took. The outbox row's ID is
   * the event ID, so a crash before the row is marked repeats nothing.
   */
  relay(now = new Date()): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<EventRow[]>`
          SELECT id, event, payload, attempts, created_at AS "createdAt" FROM outbox
          WHERE aggregate = 'notification' AND processed_at IS NULL AND dead_at IS NULL
            AND (next_attempt_at IS NULL OR next_attempt_at <= ${now})
          ORDER BY id LIMIT ${RELAY_BATCH}
          FOR UPDATE SKIP LOCKED`;
        for (const row of rows) {
          try {
            await this.send(row, now);
            await tx.outbox.update({
              where: { id: row.id },
              data: { processedAt: now, lastError: null },
            });
          } catch (error) {
            const attempts = row.attempts + 1;
            const isDead = attempts >= MAX_ATTEMPTS;
            this.logger[isDead ? 'error' : 'warn'](
              { err: error, outboxId: row.id, event: row.event, attempts },
              isDead ? 'Gave up on a notification event' : 'Could not handle a notification event',
            );
            await tx.outbox.update({
              where: { id: row.id },
              data: {
                attempts,
                lastError: (error instanceof Error ? error.message : 'unknown').slice(0, 1000),
                nextAttemptAt: new Date(now.getTime() + 5_000 * 2 ** (attempts - 1)),
                ...(isDead ? { deadAt: now } : {}),
              },
            });
          }
        }
        return rows.length;
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  }

  private async send(row: EventRow, now: Date): Promise<void> {
    const { userId, listingId } = row.payload;
    const listing = typeof listingId === 'string' ? await this.listing(listingId) : null;
    const message = messageFor(row.event, row.payload, listing);
    if (!message) return;
    const isFresh = now.getTime() - row.createdAt.getTime() < FRESH_MS;
    const { type, ...payload } = message.content;
    await this.notifications.send(userId, type, payload, {
      channels: isFresh ? message.channels : ['in_app'],
      eventId: row.id,
      now,
    });
  }

  private async listing(id: string): Promise<ListingFacts | null> {
    const row = await this.prisma.listing.findUnique({
      where: { id },
      select: { title: true, renewalCount: true },
    });
    return row && { title: row.title, canRenew: row.renewalCount < LISTING_RULES.maxRenewals };
  }
}
