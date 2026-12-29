import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { ListingDecisionBody, ListingDecisionResult } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { queueNotifications } from '../../../common/events/notification-events.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { ListingModerationService } from '../../listings/index.js';
import { ModerationCasesService } from '../../moderation/index.js';
import { ReportResolutionService } from '../reports/report-resolution.service.js';
import { SanctionsService } from '../sanctions/sanctions.service.js';
import { assertMayRestrict, assertNotSelf } from '../staff-rules.js';

import type { StaffActor } from '../../../common/auth/staff.js';

/**
 * Decisions about listings (blueprint §4.6 step 5). Everything that follows from
 * one happens in its transaction: status, case, reports, strike, message, audit.
 */
@Injectable()
export class ListingDecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingModerationService,
    private readonly cases: ModerationCasesService,
    private readonly reports: ReportResolutionService,
    private readonly sanctions: SanctionsService,
    private readonly audit: AuditService,
  ) {}

  async decide(
    actor: StaffActor,
    listingId: string,
    { decision, reasonCode, note }: ListingDecisionBody,
  ): Promise<ListingDecisionResult> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const listing = await this.listings.lock(tx, listingId);
      const { seller } = listing;
      assertNotSelf(actor, seller.id);
      if (decision === 'remove') assertMayRestrict(actor, seller);
      const target = { targetType: 'listing' as const, targetId: listingId };
      const appeals = await tx.moderationCase.count({
        where: { ...target, source: 'appeal', decidedAt: null },
      });
      // Otherwise the first moderator could answer the appeal this way.
      if (appeals > 0) throw new AppError(ERROR_CODES.CONFLICT, 'Decide the open appeal instead');

      const openCase = await this.cases.lockOpen(tx, target, actor.id, now);
      const to = await this.listings.decide(tx, listing, {
        decision,
        reasonCode,
        actorId: actor.id,
        hasOpenCase: openCase !== null,
        now,
      });
      const caseId = openCase?.id ?? (await this.cases.openByStaff(tx, target));
      await this.cases.addAction(tx, caseId, {
        action: decision,
        actorId: actor.id,
        reasonCode,
        note,
      });
      await this.cases.close(tx, caseId, { decision, reasonCode, decidedBy: actor.id }, now);
      const reportsAnswered = await this.reports.answerAll(
        tx,
        target,
        seller.id,
        decision === 'approve' ? 'dismissed' : 'actioned',
        { actorId: actor.id, now },
      );

      const hasChanged = to !== listing.status || decision === 'remove';
      let strikes = await tx.userStrike.count({ where: { userId: seller.id, revokedAt: null } });
      const givesStrike = decision === 'remove' && seller.status !== 'deleted';
      if (givesStrike) strikes++;
      if (hasChanged && seller.status !== 'deleted') {
        const message = { userId: seller.id, listingId };
        if (decision === 'approve') await queueNotifications(tx, 'listing.approved', [message]);
        else if (reasonCode && decision === 'reject') {
          await queueNotifications(tx, 'listing.rejected', [{ ...message, reasonCode }]);
        } else if (reasonCode) {
          await queueNotifications(tx, 'listing.removed', [{ ...message, reasonCode, strikes }]);
        }
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.listingDecided,
          actorId: actor.id,
          entity: 'listing',
          entityId: listingId,
          diff: {
            decision,
            from: listing.status,
            to,
            caseId,
            reportsAnswered,
            ...(reasonCode === undefined ? {} : { reasonCode }),
            ...(givesStrike ? { strikes } : {}),
          },
          ip: actor.ip,
        },
        tx,
      );
      if (givesStrike && reasonCode) {
        await this.sanctions.strike(tx, seller, { caseId, reasonCode, actor, now });
      }
      const { status } = await tx.user.findUniqueOrThrow({
        where: { id: seller.id },
        select: { status: true },
      });
      return { caseId, listingStatus: to, seller: { id: seller.id, status, strikes } };
    });
  }
}
