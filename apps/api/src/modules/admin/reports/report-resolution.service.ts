import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type {
  AdminReport,
  AdminReportPage,
  AdminReportsQuery,
  ResolveReportBody,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { queueNotifications } from '../../../common/events/notification-events.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { ListingModerationService } from '../../listings/index.js';
import { ModerationCasesService } from '../../moderation/index.js';
import { TrustService } from '../../trust/index.js';
import { assertNotSelf } from '../staff-rules.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { Prisma, Report } from '../../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
type Resolution = ResolveReportBody['resolution'];

/** The reports inbox (blueprint §4.6). */
@Injectable()
export class ReportResolutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingModerationService,
    private readonly cases: ModerationCasesService,
    private readonly trust: TrustService,
    private readonly audit: AuditService,
  ) {}

  /** Oldest first, like the queue. */
  async list(query: AdminReportsQuery): Promise<AdminReportPage> {
    const { status, targetType, reason, cursor, limit } = query;
    const rows = await this.prisma.report.findMany({
      where: {
        status,
        targetType: targetType ?? { in: ['listing', 'user'] },
        ...(reason === undefined ? {} : { reason }),
        ...(cursor === undefined ? {} : { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      reports: page.map(toAdminReport),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * Answers one report. With the last open one the case is closed too, unless a
   * hidden listing is still waiting: only a decision about it brings it back.
   */
  async resolve(
    actor: StaffActor,
    id: string,
    { resolution, note }: ResolveReportBody,
  ): Promise<AdminReport> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.report.findUnique({ where: { id } });
      if (!found) throw new AppError(ERROR_CODES.NOT_FOUND, 'Report not found');
      const { targetType, targetId } = found;
      assertNotSelf(actor, found.reporterId);
      const listing = targetType === 'listing' ? await this.listings.lock(tx, targetId) : null;
      const ownerId = listing?.sellerId ?? targetId;
      assertNotSelf(actor, ownerId);
      if (!listing) {
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${ownerId}::uuid FOR NO KEY UPDATE`;
      }
      const openCase = found.caseId
        ? await this.cases.lockById(tx, found.caseId, actor.id, now)
        : null;
      const { count } = await tx.report.updateMany({
        where: { id, status: 'open' },
        data: { status: resolution, handledBy: actor.id, handledAt: now },
      });
      if (count === 0) throw new AppError(ERROR_CODES.CONFLICT, 'This report was answered already');
      await tellReporters(tx, [found], resolution);

      // Reports from before cases were recorded have none.
      const caseId = found.caseId ?? (await this.cases.openByStaff(tx, { targetType, targetId }));
      await this.cases.addAction(tx, caseId, {
        action: `report_${resolution}`,
        actorId: actor.id,
        note,
      });
      const open = await tx.report.count({ where: { targetType, targetId, status: 'open' } });
      const isDone = open === 0 && listing?.status !== 'pending_review';
      if (found.caseId === null || (openCase && isDone)) {
        const actioned = await tx.report.count({ where: { caseId, status: 'actioned' } });
        const decision = actioned > 0 || resolution === 'actioned' ? 'actioned' : 'dismissed';
        await this.cases.close(tx, caseId, { decision, decidedBy: actor.id }, now);
      }
      if (resolution === 'actioned') await this.trust.recalculate(tx, ownerId, 'report_upheld');
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.reportResolved,
          actorId: actor.id,
          entity: 'report',
          entityId: id,
          diff: { from: 'open', to: resolution, caseId },
          ip: actor.ip,
        },
        tx,
      );
      return toAdminReport(await tx.report.findUniqueOrThrow({ where: { id } }));
    });
  }

  /** A decision about the target answers every open report about it. */
  async answerAll(
    tx: Tx,
    target: Pick<Report, 'targetType' | 'targetId'>,
    ownerId: string,
    resolution: Resolution,
    { actorId, now }: { actorId: string; now: Date },
  ): Promise<number> {
    const answered = await tx.report.updateManyAndReturn({
      where: { targetType: target.targetType, targetId: target.targetId, status: 'open' },
      data: { status: resolution, handledBy: actorId, handledAt: now },
      select: { id: true, reporterId: true },
    });
    await tellReporters(tx, answered, resolution);
    if (answered.length > 0 && resolution === 'actioned') {
      await this.trust.recalculate(tx, ownerId, 'report_upheld');
    }
    return answered.length;
  }

  /** An appeal was accepted: the reports of that case were wrong after all. */
  async overturn(
    tx: Tx,
    caseId: string,
    ownerId: string,
    { actorId, now }: { actorId: string; now: Date },
  ): Promise<void> {
    const { count } = await tx.report.updateMany({
      where: { caseId, status: 'actioned' },
      data: { status: 'dismissed', handledBy: actorId, handledAt: now },
    });
    if (count > 0) await this.trust.recalculate(tx, ownerId, 'report_dismissed');
  }
}

/** Only whether something was done, not what or to whom. */
function tellReporters(
  tx: Tx,
  reports: Pick<Report, 'id' | 'reporterId'>[],
  outcome: Resolution,
): Promise<void> {
  return queueNotifications(
    tx,
    'report.resolved',
    reports.map(({ id, reporterId }) => ({ userId: reporterId, reportId: id, outcome })),
  );
}

export function toAdminReport(row: Report): AdminReport {
  return {
    id: row.id,
    // Messages follow with the chat.
    targetType: row.targetType as AdminReport['targetType'],
    targetId: row.targetId,
    reason: row.reason,
    details: row.details,
    status: row.status,
    reporterId: row.reporterId,
    caseId: row.caseId,
    createdAt: row.createdAt.toISOString(),
    handledAt: row.handledAt?.toISOString() ?? null,
  };
}
