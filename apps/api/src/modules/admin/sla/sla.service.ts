import { Injectable } from '@nestjs/common';

import { REVIEW_SLA } from '@celis/contracts';
import type { SlaMetrics } from '@celis/contracts';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import { localDate, openSeconds, summarize } from './review-time.js';

interface Review {
  waitingSince: Date;
  decidedAt: Date;
}

/** How long listings wait for a moderator, read from their status history. */
@Injectable()
export class SlaService {
  constructor(private readonly prisma: PrismaService) {}

  async metrics(days: number, now = new Date()): Promise<SlaMetrics> {
    const since = new Date(now.getTime() - days * 86_400_000);
    const [reviews, waiting] = await Promise.all([
      this.reviews(since),
      this.prisma.$queryRaw<{ since: Date }[]>`
        SELECT max(h.created_at) AS since FROM listings l
        JOIN listing_status_history h ON h.listing_id = l.id AND h.to_status = 'pending_review'
        WHERE l.status = 'pending_review' GROUP BY l.id ORDER BY since`,
    ]);
    const byDay = new Map<string, number[]>();
    for (const { waitingSince, decidedAt } of reviews) {
      const date = localDate(decidedAt);
      byDay.set(date, [...(byDay.get(date) ?? []), openSeconds(waitingSince, decidedAt)]);
    }
    return {
      targetSec: REVIEW_SLA.targetSec,
      ...summarize([...byDay.values()].flat()),
      waiting: {
        count: waiting.length,
        overdue: waiting.filter((row) => openSeconds(row.since, now) > REVIEW_SLA.targetSec).length,
        oldestSince: waiting[0]?.since.toISOString() ?? null,
      },
      days: [...byDay]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([date, waits]) => ({ date, ...summarize(waits) })),
    };
  }
  /** The figures of all decisions from this moment on. */
  async reviewsSince(since: Date) {
    const waits = (await this.reviews(since)).map(({ waitingSince, decidedAt }) =>
      openSeconds(waitingSince, decidedAt),
    );
    return { targetSec: REVIEW_SLA.targetSec, ...summarize(waits) };
  }

  /** Decisions of moderators: a seller who deletes the listing decides nothing. */
  private reviews(since: Date): Promise<Review[]> {
    return this.prisma.$queryRaw<Review[]>`
        SELECT start.created_at AS "waitingSince", h.created_at AS "decidedAt"
        FROM listing_status_history h
        JOIN listings l ON l.id = h.listing_id AND h.actor_id IS DISTINCT FROM l.seller_id
        CROSS JOIN LATERAL (
          SELECT created_at FROM listing_status_history s
          WHERE s.listing_id = h.listing_id AND s.to_status = 'pending_review'
            AND s.created_at < h.created_at
          ORDER BY s.created_at DESC LIMIT 1) start
        WHERE h.from_status = 'pending_review' AND h.created_at > ${since}`;
  }
}
