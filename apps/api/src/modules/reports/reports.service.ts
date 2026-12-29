import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type {
  CreateReportBody,
  MyReportsQuery,
  ReportPage,
  Report as ReportResponse,
} from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { queueNotifications } from '../../common/events/notification-events.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { listingNotFound, ListingsService } from '../listings/index.js';
import { ModerationCasesService } from '../moderation/index.js';

import {
  AUTO_HIDE_MIN_TRUST,
  AUTO_HIDE_REPORTERS,
  countPeople,
  reportPriority,
} from './report-rules.js';

import type { Prisma, Report } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
type Target = Pick<CreateReportBody, 'targetType' | 'targetId'>;

/** User reports (blueprint §4.5, §4.6 step 4). Decisions: modules/admin. */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger('Reports');

  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingsService,
    private readonly cases: ModerationCasesService,
  ) {}

  /** While your report is open, reporting the same thing again returns the first one. */
  async create(reporterId: string, body: CreateReportBody): Promise<ReportResponse> {
    const { targetType, targetId, reason, details } = body;
    return this.prisma.$transaction(async (tx) => {
      const ownerId = await this.lockTarget(tx, body);
      if (ownerId === reporterId) {
        throw new AppError(
          ERROR_CODES.SELF_ACTION_NOT_ALLOWED,
          'You cannot report yourself or your own listing',
        );
      }
      const earlier = await tx.report.findFirst({
        where: { reporterId, targetType, targetId, status: 'open' },
      });
      if (earlier) return toResponse(earlier);
      const report = await tx.report.create({
        data: { reporterId, targetType, targetId, reason, details: details ?? null },
      });

      const open = await tx.report.groupBy({
        by: ['reason'],
        where: { targetType, targetId, status: 'open' },
        _count: true,
      });
      const hidden =
        targetType === 'listing' &&
        (await this.trustedReporters(tx, body)) >= AUTO_HIDE_REPORTERS &&
        (await this.listings.holdForReview(tx, targetId, 'reported'));
      const caseId = await this.cases.open(tx, {
        targetType,
        targetId,
        source: 'report',
        priority: reportPriority(
          open.map((row) => row.reason),
          hidden,
        ),
        details: {
          reports: Object.fromEntries(open.map((row) => [row.reason, row._count])),
          ...(hidden ? { autoHidden: true } : {}),
        },
      });
      await tx.report.update({ where: { id: report.id }, data: { caseId } });
      if (hidden) {
        await queueNotifications(tx, 'listing.auto_hidden', [
          { userId: ownerId, listingId: targetId },
        ]);
        this.logger.warn({ listingId: targetId }, 'Listing hidden after user reports');
      }
      return toResponse(report);
    });
  }

  /** Newest first. */
  async listMine(reporterId: string, { cursor, limit }: MyReportsQuery): Promise<ReportPage> {
    const rows = await this.prisma.report.findMany({
      where: { reporterId, ...(cursor === undefined ? {} : { id: { lt: cursor } }) },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      reports: page.map(toResponse),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * Makes reports about the same thing wait for each other, so that they are
   * counted right. Order as everywhere: the seller, then the listing. Returns the owner.
   */
  private async lockTarget(tx: Tx, { targetType, targetId }: Target): Promise<string> {
    let ownerId = targetId;
    if (targetType === 'listing') {
      const listing = await tx.listing.findUnique({
        where: { id: targetId },
        select: { sellerId: true, publishedAt: true },
      });
      // Drafts are nobody's business. Listings that went offline can still be reported.
      if (!listing?.publishedAt) throw listingNotFound();
      ownerId = listing.sellerId;
    }
    const users = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM users WHERE id = ${ownerId}::uuid AND status <> 'deleted' FOR NO KEY UPDATE`;
    if (users.length === 0) {
      throw targetType === 'listing'
        ? listingNotFound()
        : new AppError(ERROR_CODES.NOT_FOUND, 'User not found');
    }
    if (targetType === 'listing') {
      await tx.$queryRaw`SELECT 1 FROM listings WHERE id = ${targetId}::uuid FOR NO KEY UPDATE`;
    }
    return ownerId;
  }

  /** Different people with an open report about this and enough trust. */
  private async trustedReporters(tx: Tx, { targetType, targetId }: Target): Promise<number> {
    const reporters = await tx.user.findMany({
      where: {
        trustScore: { gte: AUTO_HIDE_MIN_TRUST },
        status: { in: ['active', 'limited'] },
        reportsFiled: { some: { targetType, targetId, status: 'open' } },
      },
      select: { deviceFingerprints: { select: { deviceId: true } } },
    });
    return countPeople(
      reporters.map((user) => ({ devices: user.deviceFingerprints.map((row) => row.deviceId) })),
    );
  }
}

function toResponse(report: Report): ReportResponse {
  return {
    id: report.id,
    // Users can only report these two until there is a chat.
    targetType: report.targetType as ReportResponse['targetType'],
    targetId: report.targetId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    handledAt: report.handledAt?.toISOString() ?? null,
  };
}
