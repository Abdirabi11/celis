import { Injectable } from '@nestjs/common';

import type { ReportGroup, ReportGroupPage, ReportGroupsQuery } from '@celis/contracts';

import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { CasesService, toUserRef, USER_REF_SELECT } from '../cases/cases.service.js';

import { toAdminReport } from './report-resolution.service.js';

/** Enough to see what it is about; `openCount` has the whole number. */
const REPORTS_SHOWN = 20;

/** The inbox by what was reported (blueprint §4.6), instead of one row per report. */
@Injectable()
export class ReportGroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cases: CasesService,
  ) {}

  /** By the oldest open report, oldest first. */
  async list(query: ReportGroupsQuery): Promise<ReportGroupPage> {
    const { targetType, reason, cursor, limit } = query;
    const type =
      targetType === undefined
        ? Prisma.sql`target_type IN ('listing', 'user')`
        : Prisma.sql`target_type = ${targetType}::"TargetType"`;
    // IDs are UUIDv7: the smallest is the oldest. Postgres 16 has no min(uuid).
    const having = [Prisma.sql`true`];
    if (cursor !== undefined) having.push(Prisma.sql`min(id::text) > ${cursor.toLowerCase()}`);
    if (reason !== undefined) {
      having.push(Prisma.sql`bool_or(reason = ${reason}::"ReportReason")`);
    }
    const rows = await this.prisma.$queryRaw<
      (Pick<ReportGroup, 'targetType' | 'targetId'> & { first: string })[]
    >`
      SELECT target_type AS "targetType", target_id AS "targetId", min(id::text) AS first
      FROM reports WHERE status = 'open' AND ${type}
      GROUP BY target_type, target_id HAVING ${Prisma.join(having, ' AND ')}
      ORDER BY first LIMIT ${limit + 1}`;
    const page = rows.slice(0, limit);
    return {
      groups: await this.load(page),
      nextCursor: rows.length > limit ? (page.at(-1)?.first ?? null) : null,
    };
  }

  private async load(
    targets: Pick<ReportGroup, 'targetType' | 'targetId'>[],
  ): Promise<ReportGroup[]> {
    if (targets.length === 0) return [];
    const reports = await this.prisma.report.findMany({
      where: {
        status: 'open',
        OR: targets.map(({ targetType, targetId }) => ({ targetType, targetId })),
      },
      include: { reporter: { select: USER_REF_SELECT } },
      orderBy: { id: 'asc' },
    });
    const [describe, answered] = await Promise.all([
      this.cases.describeTargets(targets),
      this.prisma.report.groupBy({
        by: ['reporterId', 'status'],
        where: {
          reporterId: { in: [...new Set(reports.map((row) => row.reporterId))] },
          status: { not: 'open' },
        },
        _count: true,
      }),
    ]);
    const answers = new Map(answered.map((row) => [`${row.reporterId} ${row.status}`, row._count]));
    return targets.flatMap(({ targetType, targetId }) => {
      const own = reports.filter(
        (row) => row.targetType === targetType && row.targetId === targetId,
      );
      const [oldest] = own;
      // Answered since the first query.
      if (!oldest) return [];
      const reasons: ReportGroup['reasons'] = {};
      for (const { reason } of own) reasons[reason] = (reasons[reason] ?? 0) + 1;
      return {
        targetType,
        targetId,
        openCount: own.length,
        reasons,
        since: oldest.createdAt.toISOString(),
        ...describe(targetId),
        reports: own.slice(0, REPORTS_SHOWN).map((row) => ({
          ...toAdminReport(row),
          reporter: {
            ...toUserRef(row.reporter),
            reportsActioned: answers.get(`${row.reporterId} actioned`) ?? 0,
            reportsDismissed: answers.get(`${row.reporterId} dismissed`) ?? 0,
          },
        })),
      };
    });
  }
}
