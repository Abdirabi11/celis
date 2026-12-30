import { Injectable } from '@nestjs/common';

import { CASE_LOCK_SEC, ERROR_CODES } from '@celis/contracts';
import type {
  CaseClaim,
  ModerationCase as CaseResponse,
  ModerationQueue,
  QueueQuery,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { effectiveStatus } from '../../../common/auth/user-status.js';
import { AppError } from '../../../common/errors/app-error.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { MediaService } from '../../media/index.js';
import { ModerationCasesService } from '../../moderation/index.js';
import { needsOtherReviewer } from '../appeals/appeals.service.js';
import { ReportResolutionService } from '../reports/report-resolution.service.js';
import { assertNotSelf } from '../staff-rules.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { ModerationCase, User } from '../../../generated/prisma/client.js';

/** What the queue shows about a person. */
export const USER_REF_SELECT = {
  id: true,
  displayName: true,
  status: true,
  statusUntil: true,
  trustScore: true,
  _count: { select: { strikes: { where: { revokedAt: null } } } },
} as const satisfies Prisma.UserSelect;

export function toUserRef(
  row: Pick<User, 'id' | 'displayName' | 'status' | 'statusUntil' | 'trustScore'> & {
    _count: { strikes: number };
  },
) {
  return {
    id: row.id,
    displayName: row.displayName,
    status: effectiveStatus(row, new Date()),
    trustScore: row.trustScore,
    strikes: row._count.strikes,
  };
}

/** The review queue and claiming cases (blueprint §4.6). */
@Injectable()
export class CasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cases: ModerationCasesService,
    private readonly reports: ReportResolutionService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
  ) {}

  /** Oldest first. Claimed cases stay in the list, so that nobody wonders where they went. */
  async queue(viewerId: string, query: QueueQuery): Promise<ModerationQueue> {
    const { city, category, source, minAgeMinutes, minPriority, cursor, limit } = query;
    const filters = [Prisma.sql`c.decided_at IS NULL`];
    if (query.decidableByMe === 'true') {
      filters.push(Prisma.sql`NOT EXISTS (
        SELECT 1 FROM appeals a LEFT JOIN moderation_cases first ON first.id = a.appealed_case_id
        WHERE a.case_id = c.id
          AND (a.user_id = ${viewerId}::uuid OR first.decided_by = ${viewerId}::uuid))`);
    }
    if (source !== undefined) filters.push(Prisma.sql`c.source = ${source}::"ModerationSource"`);
    if (minPriority !== undefined) filters.push(Prisma.sql`c.priority >= ${minPriority}`);
    if (minAgeMinutes !== undefined) {
      const before = new Date(Date.now() - minAgeMinutes * 60_000);
      filters.push(Prisma.sql`c.created_at <= ${before}`);
    }
    if (city !== undefined) {
      filters.push(Prisma.sql`l.city_id IN (
        SELECT id FROM cities WHERE slug = ${city} OR id::text = ${city.toLowerCase()})`);
    }
    if (category !== undefined) {
      filters.push(Prisma.sql`l.category_id IN (
        WITH RECURSIVE tree AS (
          SELECT id FROM categories WHERE slug = ${category} OR id::text = ${category.toLowerCase()}
          UNION SELECT child.id FROM categories child JOIN tree ON child.parent_id = tree.id)
        SELECT id FROM tree)`);
    }
    const matching = Prisma.sql`
      FROM moderation_cases c
      LEFT JOIN listings l ON c.target_type = 'listing' AND l.id = c.target_id
      WHERE ${Prisma.join(filters, ' AND ')}`;
    const after = cursor === undefined ? Prisma.empty : Prisma.sql`AND c.id > ${cursor}::uuid`;
    // IDs are UUIDv7: their order is the order of creation.
    const [ids, [counted]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT c.id ${matching} ${after} ORDER BY c.id LIMIT ${limit + 1}`,
      this.prisma.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${matching}`,
    ]);
    const page = ids.slice(0, limit).map((row) => row.id);
    return {
      cases: await this.load(page, viewerId),
      nextCursor: ids.length > limit ? (page.at(-1) ?? null) : null,
      total: counted?.total ?? 0,
    };
  }

  /** Reserves the case for 10 minutes. Claiming it again starts them anew. */
  async claim(actor: StaffActor, id: string): Promise<CaseClaim> {
    const now = new Date();
    const until = new Date(now.getTime() + CASE_LOCK_SEC * 1000);
    await this.prisma.$transaction(async (tx) => {
      await this.lockCase(tx, id, actor.id, now);
      const appeal = await tx.appeal.findUnique({
        where: { caseId: id },
        select: { userId: true, appealedCase: { select: { decidedBy: true } } },
      });
      if (appeal) assertNotSelf(actor, appeal.userId);
      if (appeal?.appealedCase?.decidedBy === actor.id) throw needsOtherReviewer();
      await tx.moderationCase.update({
        where: { id },
        data: { assignedTo: actor.id, assignedUntil: until },
      });
      await this.cases.addAction(tx, id, { action: 'claim', actorId: actor.id });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.caseClaimed,
          actorId: actor.id,
          entity: 'moderation_case',
          entityId: id,
          diff: { until: until.toISOString() },
          ip: actor.ip,
        },
        tx,
      );
    });
    return { caseId: id, until: until.toISOString() };
  }

  /** Gives a claimed case back, e.g. when the moderator skips it. Safe to repeat. */
  async release(actor: StaffActor, id: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM moderation_cases WHERE id = ${id}::uuid FOR UPDATE`;
      const found = await tx.moderationCase.findUnique({ where: { id } });
      if (!found) throw new AppError(ERROR_CODES.NOT_FOUND, 'Case not found');
      const isMine = found.assignedTo === actor.id && (found.assignedUntil ?? now) > now;
      if (!isMine || found.decidedAt) return;
      await tx.moderationCase.update({
        where: { id },
        data: { assignedTo: null, assignedUntil: null },
      });
      await this.cases.addAction(tx, id, { action: 'release', actorId: actor.id });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.caseReleased,
          actorId: actor.id,
          entity: 'moderation_case',
          entityId: id,
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  /** The case that a decision about the listing would close. An open appeal comes first. */
  async openFor(listingId: string, viewerId: string): Promise<CaseResponse | null> {
    const rows = await this.prisma.moderationCase.findMany({
      where: { targetType: 'listing', targetId: listingId, decidedAt: null },
      select: { id: true, source: true },
    });
    const first = rows.find((row) => row.source === 'appeal') ?? rows[0];
    return first ? ((await this.load([first.id], viewerId))[0] ?? null) : null;
  }

  /** For cases about photos and people when there is nothing to do. */
  async close(actor: StaffActor, id: string, note: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.moderationCase.findUnique({ where: { id } });
      if (found?.targetType === 'user') {
        assertNotSelf(actor, found.targetId);
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${found.targetId}::uuid FOR NO KEY UPDATE`;
      }
      const { targetType, targetId, source } = await this.lockCase(tx, id, actor.id, now);
      if (targetType === 'listing' || source === 'appeal') {
        throw new AppError(ERROR_CODES.CONFLICT, 'This case needs a decision');
      }
      if (targetType === 'user') {
        const by = { actorId: actor.id, now };
        await this.reports.answerAll(tx, { targetType, targetId }, targetId, 'dismissed', by);
      }
      await this.cases.addAction(tx, id, { action: 'dismiss', actorId: actor.id, note });
      await this.cases.close(tx, id, { decision: 'dismissed', decidedBy: actor.id }, now);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.caseClosed,
          actorId: actor.id,
          entity: 'moderation_case',
          entityId: id,
          diff: { decision: 'dismissed', targetType, targetId },
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  private async lockCase(
    tx: Prisma.TransactionClient,
    id: string,
    moderatorId: string,
    now: Date,
  ): Promise<ModerationCase> {
    const row = await this.cases.lockById(tx, id, moderatorId, now);
    if (row) return row;
    const exists = await tx.moderationCase.count({ where: { id } });
    throw exists > 0
      ? new AppError(ERROR_CODES.CONFLICT, 'This case is closed')
      : new AppError(ERROR_CODES.NOT_FOUND, 'Case not found');
  }

  private async load(ids: string[], viewerId: string): Promise<CaseResponse[]> {
    const rows = await this.prisma.moderationCase.findMany({
      where: { id: { in: ids } },
      orderBy: { id: 'asc' },
      include: {
        appeal: {
          select: {
            id: true,
            message: true,
            appealedCase: {
              select: {
                decidedBy: true,
                decision: true,
                decisionReasonCode: true,
                decidedAt: true,
              },
            },
          },
        },
        assignee: { select: { displayName: true } },
      },
    });
    const describe = await this.describeTargets(rows);
    const now = new Date();
    return rows.map((row) => {
      const appealed = row.appeal?.appealedCase;
      return {
        id: row.id,
        targetType: row.targetType,
        targetId: row.targetId,
        source: row.source,
        priority: row.priority,
        details: (row.details ?? {}) as CaseResponse['details'],
        createdAt: row.createdAt.toISOString(),
        claim:
          row.assignedTo && row.assignedUntil && row.assignedUntil > now
            ? {
                moderatorId: row.assignedTo,
                moderatorName: row.assignee?.displayName ?? null,
                until: row.assignedUntil.toISOString(),
              }
            : null,
        ...describe(row.targetId),
        appeal: row.appeal && {
          id: row.appeal.id,
          message: row.appeal.message,
          isOwnDecision: appealed?.decidedBy === viewerId,
          decision:
            appealed?.decision && appealed.decidedAt
              ? {
                  action: appealed.decision,
                  reasonCode: appealed.decisionReasonCode,
                  decidedAt: appealed.decidedAt.toISOString(),
                }
              : null,
        },
      };
    });
  }

  /** The listings and people behind cases or reports, by the ID of the target. */
  async describeTargets(
    rows: readonly Pick<ModerationCase, 'targetType' | 'targetId'>[],
  ): Promise<(targetId: string) => Pick<CaseResponse, 'listing' | 'owner'>> {
    const targets = (type: ModerationCase['targetType']) =>
      rows.filter((row) => row.targetType === type).map((row) => row.targetId);
    const [listings, photos] = await Promise.all([
      this.prisma.listing.findMany({
        where: { id: { in: targets('listing') } },
        select: {
          id: true,
          title: true,
          status: true,
          priceMinor: true,
          currency: true,
          categoryId: true,
          cityId: true,
          sellerId: true,
          media: {
            orderBy: { position: 'asc' },
            take: 1,
            select: { media: { select: { variants: true } } },
          },
        },
      }),
      this.prisma.media.findMany({
        where: { id: { in: targets('media') } },
        select: { id: true, ownerId: true },
      }),
    ]);
    const listingById = new Map(listings.map((listing) => [listing.id, listing]));
    const ownerOf = new Map<string, string | null>([
      ...listings.map((listing) => [listing.id, listing.sellerId] as const),
      ...photos.map((photo) => [photo.id, photo.ownerId] as const),
      ...targets('user').map((id) => [id, id] as const),
    ]);
    const owners = await this.prisma.user.findMany({
      where: { id: { in: [...ownerOf.values()].filter((id) => id !== null) } },
      select: USER_REF_SELECT,
    });
    const ownerById = new Map(owners.map((owner) => [owner.id, toUserRef(owner)]));
    return (targetId) => {
      const listing = listingById.get(targetId);
      const cover = listing?.media[0]?.media;
      return {
        listing: listing
          ? {
              id: listing.id,
              title: listing.title,
              status: listing.status,
              priceMinor: Number(listing.priceMinor),
              currency: listing.currency,
              categoryId: listing.categoryId,
              cityId: listing.cityId,
              image: (cover && this.media.variantsOf(cover)?.card.url) ?? null,
            }
          : null,
        owner: ownerById.get(ownerOf.get(targetId) ?? '') ?? null,
      };
    };
  }
}
