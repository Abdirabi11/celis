import { Injectable } from '@nestjs/common';

import { ERROR_CODES, MODERATION_REASON_CODES } from '@celis/contracts';
import type {
  Appeal as AppealResponse,
  AppealDecisionBody,
  CreateAppealBody,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { queueNotifications } from '../../../common/events/notification-events.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { ListingModerationService, listingNotFound } from '../../listings/index.js';
import { ModerationCasesService } from '../../moderation/index.js';
import { ReportResolutionService } from '../reports/report-resolution.service.js';
import { SanctionsService } from '../sanctions/sanctions.service.js';
import { assertNotSelf } from '../staff-rules.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { Appeal, Prisma } from '../../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

/** Before most of the queue: somebody may have been treated wrongly. */
const APPEAL_PRIORITY = 80;

interface AppealedDecision {
  /** Unique per decision: each one can be appealed once. */
  ref: string;
  /** null: the automatic checks decided. */
  caseId: string | null;
}

/** Appeals (blueprint §4.6 step 6). Another moderator than the first one decides them. */
@Injectable()
export class AppealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingModerationService,
    private readonly cases: ModerationCasesService,
    private readonly reports: ReportResolutionService,
    private readonly sanctions: SanctionsService,
    private readonly audit: AuditService,
  ) {}

  async create(userId: string, body: CreateAppealBody): Promise<AppealResponse> {
    return this.prisma.$transaction(async (tx) => {
      const { targetType, message } = body;
      const targetId = body.targetType === 'listing' ? body.targetId : userId;
      const decision =
        targetType === 'listing'
          ? await this.listingDecision(tx, userId, targetId)
          : await this.accountDecision(tx, userId);
      const earlier = await tx.appeal.count({ where: { decisionRef: decision.ref } });
      if (earlier > 0) throw notPossible('You have appealed this decision already');
      const { id: caseId } = await tx.moderationCase.create({
        data: { targetType, targetId, source: 'appeal', priority: APPEAL_PRIORITY, details: {} },
        select: { id: true },
      });
      const appeal = await tx.appeal.create({
        data: {
          userId,
          targetType,
          targetId,
          message,
          decisionRef: decision.ref,
          appealedCaseId: decision.caseId,
          caseId,
        },
      });
      return toResponse(appeal, null);
    });
  }

  async decide(
    actor: StaffActor,
    id: string,
    { decision, note }: AppealDecisionBody,
  ): Promise<AppealResponse> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const appeal = await tx.appeal.findUnique({
        where: { id },
        include: { appealedCase: { select: { decidedBy: true } } },
      });
      if (!appeal) throw new AppError(ERROR_CODES.NOT_FOUND, 'Appeal not found');
      assertNotSelf(actor, appeal.userId);
      if (appeal.appealedCase?.decidedBy === actor.id) throw needsOtherReviewer();

      const listing =
        appeal.targetType === 'listing' ? await this.listings.lock(tx, appeal.targetId) : null;
      if (!listing) {
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${appeal.userId}::uuid FOR NO KEY UPDATE`;
      }
      const user = await tx.user.findUniqueOrThrow({ where: { id: appeal.userId } });
      const openCase = await this.cases.lockById(tx, appeal.caseId, actor.id, now);
      if (!openCase) throw new AppError(ERROR_CODES.CONFLICT, 'This appeal is closed');

      const outcome = decision === 'accept' ? 'accept_appeal' : 'reject_appeal';
      await this.cases.addAction(tx, appeal.caseId, { action: outcome, actorId: actor.id, note });
      await this.cases.close(tx, appeal.caseId, { decision: outcome, decidedBy: actor.id }, now);
      if (user.status !== 'deleted') {
        const event = decision === 'accept' ? 'appeal.accepted' : 'appeal.rejected';
        await queueNotifications(tx, event, [
          { userId: user.id, listingId: listing ? listing.id : null },
        ]);
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.appealDecided,
          actorId: actor.id,
          entity: 'appeal',
          entityId: id,
          diff: {
            decision,
            targetType: appeal.targetType,
            targetId: appeal.targetId,
            appealedCaseId: appeal.appealedCaseId,
          },
          ip: actor.ip,
        },
        tx,
      );
      if (decision === 'accept' && user.status !== 'deleted') {
        if (listing) {
          await this.listings.restore(tx, listing, {
            decisionId: appeal.decisionRef,
            actorId: actor.id,
            now,
          });
        } else if (user.status === 'limited') {
          await this.sanctions.setStatus(tx, user, { status: 'active', actor }, now);
        }
        if (appeal.appealedCaseId) {
          await this.reports.overturn(tx, appeal.appealedCaseId, user.id, {
            actorId: actor.id,
            now,
          });
          await this.sanctions.revokeStrike(tx, user, appeal.appealedCaseId, actor, now);
        }
      }
      return toResponse(appeal, outcome);
    });
  }

  /** The refusal or removal that the listing is in now. */
  private async listingDecision(tx: Tx, userId: string, id: string): Promise<AppealedDecision> {
    const owned = await tx.listing.count({ where: { id, sellerId: userId } });
    if (owned === 0) throw listingNotFound();
    const listing = await this.listings.lock(tx, id);
    const isOurs = (MODERATION_REASON_CODES as readonly (string | null)[]).includes(
      listing.statusReason,
    );
    if (!isOurs || (listing.status !== 'rejected' && listing.status !== 'removed')) {
      throw notPossible('We have not refused or removed this listing');
    }
    const change = await tx.listingStatusHistory.findFirst({
      where: { listingId: id, toStatus: listing.status },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!change) throw notPossible('There is no decision to appeal');
    // Rejected by the automatic checks: the seller's own action caused it.
    if (change.actorId === null || change.actorId === userId)
      return { ref: change.id, caseId: null };
    const decided = await tx.moderationCase.findFirst({
      where: {
        targetType: 'listing',
        targetId: id,
        decision: listing.status === 'rejected' ? 'reject' : 'remove',
      },
      orderBy: { decidedAt: 'desc' },
      select: { id: true },
    });
    return { ref: change.id, caseId: decided?.id ?? null };
  }

  /** The limit on the account. People who are suspended or banned cannot sign in to get here. */
  private async accountDecision(tx: Tx, userId: string): Promise<AppealedDecision> {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.status === 'limited' && user.statusReason === 'strikes') {
      throw notPossible('Appeal the removal of the listing instead');
    }
    const decided =
      user.status === 'limited'
        ? await tx.moderationCase.findFirst({
            where: { targetType: 'user', targetId: userId, decision: 'limit' },
            orderBy: { decidedAt: 'desc' },
            select: { id: true },
          })
        : null;
    if (!decided) throw notPossible('Your account is not limited');
    return { ref: decided.id, caseId: decided.id };
  }
}

export const needsOtherReviewer = () =>
  new AppError(
    ERROR_CODES.APPEAL_NEEDS_OTHER_REVIEWER,
    'You made this decision. Another moderator has to review the appeal',
  );

const notPossible = (message: string) => new AppError(ERROR_CODES.APPEAL_NOT_POSSIBLE, message);

function toResponse(appeal: Appeal, outcome: string | null): AppealResponse {
  return {
    id: appeal.id,
    targetType: appeal.targetType as AppealResponse['targetType'],
    targetId: appeal.targetId,
    message: appeal.message,
    status:
      outcome === null
        ? 'open'
        : outcome === 'accept_appeal'
          ? 'accepted'
          : outcome === 'reject_appeal'
            ? 'rejected'
            : 'withdrawn',
    createdAt: appeal.createdAt.toISOString(),
  };
}
