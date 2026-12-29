import { Injectable } from '@nestjs/common';

import { MODERATION_REASON_CODES } from '@celis/contracts';
import type { TrustTier } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

import { ACCOUNT_AGE_MILESTONES, calculateTrust, getTier } from './trust-rules.js';

import type { Prisma } from '../../generated/prisma/client.js';
import type { TierInput, TrustFacts } from './trust-rules.js';

/** Why the score was calculated again. Stored in the audit log. */
export type TrustReason =
  | 'phone_verified'
  | 'account_age'
  | 'listing_sold'
  | 'listing_rejected'
  | 'rejection_lifted'
  | 'listing_removed'
  | 'report_upheld'
  | 'report_dismissed'
  | 'block_received'
  | 'block_removed';

const BATCH = 200;

/**
 * The internal trust score (blueprint §4.5).
 *
 * An event does not add or subtract points. It makes the service count again
 * what is in the database, so a repeated event changes nothing, and what is
 * undone (an unblock, a lifted rejection) no longer counts.
 */
@Injectable()
export class TrustService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  getTier(user: TierInput): TrustTier {
    return getTier(user);
  }

  /**
   * Call it after the change, in the same transaction. Locks the user row: a
   * transaction that also locks listings must have locked their seller first.
   */
  async recalculate(
    tx: Prisma.TransactionClient,
    userId: string,
    reason: TrustReason,
    now = new Date(),
  ): Promise<number | null> {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { trustScore: true, createdAt: true, status: true },
    });
    if (!user || user.status === 'deleted') return null;
    const { score, factors } = calculateTrust(await this.facts(tx, userId), user.createdAt, now);
    await tx.user.update({
      where: { id: userId },
      data: { trustScore: score, trustCheckedAt: now },
    });
    if (score !== user.trustScore) {
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.trustChanged,
          // Not the person behind it: this must never lead back to who blocked or reported.
          actorId: null,
          entity: 'user',
          entityId: userId,
          diff: { from: user.trustScore, to: score, reason, factors },
        },
        tx,
      );
    }
    return score;
  }

  /** Daily: accounts that reached a milestone since the last look, or were never looked at. */
  async recalculateByAge(now = new Date()): Promise<number> {
    let total = 0;
    for (;;) {
      const due = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM users u
        WHERE status <> 'deleted' AND (trust_checked_at IS NULL OR EXISTS (
          SELECT 1 FROM unnest(${[...ACCOUNT_AGE_MILESTONES]}::int[]) AS days
          WHERE u.created_at + days * interval '1 day' <= ${now}
            AND u.created_at + days * interval '1 day' > u.trust_checked_at))
        ORDER BY id LIMIT ${BATCH}`;
      for (const { id } of due) {
        await this.prisma.$transaction((tx) => this.recalculate(tx, id, 'account_age', now));
      }
      total += due.length;
      if (due.length < BATCH) return total;
    }
  }

  private async facts(tx: Prisma.TransactionClient, userId: string): Promise<TrustFacts> {
    const [facts] = await tx.$queryRaw<TrustFacts[]>`
      SELECT
        (SELECT count(*) FROM user_identities
          WHERE user_id = ${userId}::uuid AND type = 'phone' AND verified_at IS NOT NULL
        )::int AS "phoneVerified",
        (SELECT count(*) FROM listings l
          WHERE l.seller_id = ${userId}::uuid
            AND EXISTS (SELECT 1 FROM listing_status_history h
              WHERE h.listing_id = l.id AND h.to_status = 'sold')
            AND EXISTS (SELECT 1 FROM contact_events c WHERE c.listing_id = l.id)
        )::int AS "listingSold",
        -- Rejected, or removed by a moderator. Does not count when it was lifted later (an appeal).
        (SELECT count(*) FROM listings l
          WHERE l.seller_id = ${userId}::uuid
            AND EXISTS (SELECT 1 FROM listing_status_history h
              WHERE h.listing_id = l.id AND (h.to_status = 'rejected'
                OR (h.to_status = 'removed' AND h.reason = ANY(${[...MODERATION_REASON_CODES]})))
                AND NOT EXISTS (SELECT 1 FROM listing_status_history later
                  WHERE later.listing_id = l.id
                    AND (later.to_status = 'active' OR later.reason = 'appeal_accepted')
                    AND later.created_at > h.created_at))
        )::int AS "listingRejected",
        -- Reports of the same case count once.
        (SELECT count(DISTINCT coalesce(r.case_id::text, r.target_id::text || r.handled_at::text))
          FROM reports r
          WHERE r.status = 'actioned' AND (
            (r.target_type = 'user' AND r.target_id = ${userId}::uuid)
            OR (r.target_type = 'listing' AND r.target_id IN (
              SELECT id FROM listings WHERE seller_id = ${userId}::uuid)))
        )::int AS "reportUpheld",
        (SELECT count(*) FROM blocks WHERE blocked_id = ${userId}::uuid)::int AS "blockReceived"`;
    if (!facts) throw new Error('A SELECT without FROM always has one row');
    return facts;
  }
}
