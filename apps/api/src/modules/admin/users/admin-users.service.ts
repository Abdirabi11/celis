import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type {
  AdminUser,
  ModerationReasonCode,
  UserBadgeBody,
  UserRestriction,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { IdentityService, SessionService } from '../../auth/index.js';
import { ModerationCasesService } from '../../moderation/index.js';
import { getTier } from '../../trust/index.js';
import { badgesFor } from '../../users/index.js';
import { toUserRef, USER_REF_SELECT } from '../cases/cases.service.js';
import { ReportResolutionService, toAdminReport } from '../reports/report-resolution.service.js';
import { SanctionsService } from '../sanctions/sanctions.service.js';
import { assertMayRestrict } from '../staff-rules.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { Prisma, User } from '../../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

const LISTINGS_SHOWN = 20;
const REPORTS_SHOWN = 20;
const HISTORY_SHOWN = 50;
const LINKED_SHOWN = 50;

const SEVERITY = { active: 0, limited: 1, suspended: 2, banned: 3 } as const;

export interface Restriction {
  status: 'limited' | 'suspended' | 'banned';
  reasonCode: ModerationReasonCode;
  note?: string | undefined;
  days?: number | undefined;
}

/** User management (blueprint §4.6). */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identities: IdentityService,
    private readonly sessions: SessionService,
    private readonly cases: ModerationCasesService,
    private readonly reports: ReportResolutionService,
    private readonly sanctions: SanctionsService,
    private readonly audit: AuditService,
  ) {}

  async get(id: string): Promise<AdminUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...USER_REF_SELECT,
        role: true,
        locale: true,
        statusReason: true,
        createdAt: true,
        lastActiveAt: true,
        verifications: { where: { status: 'approved' }, select: { type: true } },
        _count: { select: { ...USER_REF_SELECT._count.select, reportsFiled: true } },
      },
    });
    if (!user) throw userNotFound();
    const listingRows = await this.prisma.listing.findMany({
      where: { sellerId: id },
      select: { id: true, title: true, status: true, statusReason: true, createdAt: true },
      orderBy: { id: 'desc' },
    });
    const about = [
      { targetType: 'user' as const, targetId: id },
      { targetType: 'listing' as const, targetId: { in: listingRows.map((row) => row.id) } },
    ];
    const [identities, reports, filed, strikes, sessions, actions, linked] = await Promise.all([
      this.identities.list(id),
      this.prisma.report.findMany({
        where: { OR: about },
        orderBy: { id: 'desc' },
        take: REPORTS_SHOWN,
      }),
      this.prisma.report.findMany({
        where: { reporterId: id, targetType: { in: ['listing', 'user'] } },
        orderBy: { id: 'desc' },
        take: REPORTS_SHOWN,
      }),
      this.prisma.userStrike.findMany({ where: { userId: id }, orderBy: { id: 'desc' } }),
      this.sessions.listForUser(id, ''),
      this.prisma.moderationAction.findMany({
        where: { case: { OR: about } },
        include: {
          case: { select: { targetType: true, targetId: true } },
          actor: { select: { displayName: true } },
        },
        orderBy: { id: 'desc' },
        take: HISTORY_SHOWN,
      }),
      this.linkedAccounts(id),
    ]);
    const listingCounts: AdminUser['listingCounts'] = {};
    for (const { status } of listingRows) listingCounts[status] = (listingCounts[status] ?? 0) + 1;
    const ref = toUserRef(user);
    const isRestricted = ref.status !== 'active';
    return {
      ...ref,
      role: user.role,
      locale: user.locale,
      trustTier: getTier(user),
      statusUntil: isRestricted ? (user.statusUntil?.toISOString() ?? null) : null,
      statusReason: isRestricted ? user.statusReason : null,
      badges: badgesFor({
        role: user.role,
        hasVerifiedPhone: identities.some((i) => i.type === 'phone' && i.verifiedAt !== null),
        approved: user.verifications.map((row) => row.type),
      }),
      identities,
      createdAt: user.createdAt.toISOString(),
      lastActiveAt: user.lastActiveAt?.toISOString() ?? null,
      listingCounts,
      listings: listingRows
        .slice(0, LISTINGS_SHOWN)
        .map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      reportsReceived: reports.map(toAdminReport),
      reportsFiledCount: user._count.reportsFiled,
      reportsFiled: filed.map(toAdminReport),
      strikeHistory: strikes.map((row) => ({
        id: row.id,
        caseId: row.caseId,
        reasonCode: row.reasonCode,
        createdAt: row.createdAt.toISOString(),
        revokedAt: row.revokedAt?.toISOString() ?? null,
      })),
      sessions: sessions.map(({ ip: _ip, isCurrent: _isCurrent, ...session }) => session),
      history: actions.map((row) => ({
        caseId: row.caseId,
        targetType: row.case.targetType,
        targetId: row.case.targetId,
        action: row.action,
        reasonCode: row.reasonCode,
        note: row.note,
        actorId: row.actorId,
        actorName: row.actor?.displayName ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      linkedAccounts: linked,
    };
  }

  async restrict(actor: StaffActor, id: string, input: Restriction): Promise<UserRestriction> {
    const { status, reasonCode, note, days } = input;
    const now = new Date();
    const until = days === undefined ? null : new Date(now.getTime() + days * 86_400_000);
    return this.prisma.$transaction(async (tx) => {
      const user = await this.lock(tx, id);
      assertMayRestrict(actor, user);
      // Lifting comes first, so that nobody shortens a ban by accident.
      if (user.status === 'banned' || SEVERITY[user.status] > SEVERITY[status]) {
        throw new AppError(ERROR_CODES.CONFLICT, `This account is ${user.status} already`);
      }
      const target = { targetType: 'user' as const, targetId: id };
      const openCase = await this.cases.lockOpen(tx, target, actor.id, now);
      const caseId = openCase?.id ?? (await this.cases.openByStaff(tx, target));
      const decision = ({ limited: 'limit', suspended: 'suspend', banned: 'ban' } as const)[status];
      const by = { actorId: actor.id, reasonCode };
      await this.cases.addAction(tx, caseId, { action: decision, ...by, note });
      await this.cases.close(tx, caseId, { decision, reasonCode, decidedBy: actor.id }, now);
      await this.reports.answerAll(tx, target, id, 'actioned', { actorId: actor.id, now });
      const change = { status, until, origin: 'staff', reasonCode, actor } as const;
      await this.sanctions.setStatus(tx, user, change, now);
      return { userId: id, status, until: until?.toISOString() ?? null };
    });
  }

  /** Lifts a limit, a suspension or a ban. Strikes stay: the next one counts on from there. */
  async unban(actor: StaffActor, id: string, note: string): Promise<UserRestriction> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const user = await this.lock(tx, id);
      assertMayRestrict(actor, user);
      if (user.status === 'active') {
        throw new AppError(ERROR_CODES.CONFLICT, 'This account is not restricted');
      }
      await this.decided(tx, actor, id, 'unban', note, now);
      await this.sanctions.setStatus(tx, user, { status: 'active', actor }, now);
      return { userId: id, status: 'active', until: null };
    });
  }

  /** Safe to repeat. */
  async setBadge(
    actor: StaffActor,
    id: string,
    { badge, granted, note }: UserBadgeBody,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const user = await this.lock(tx, id);
      assertMayRestrict(actor, user);
      const where = { userId: id, type: badge, status: 'approved' as const };
      const current = await tx.userVerification.count({ where });
      if (current > 0 === granted) return;
      const reviewed = { reviewedBy: actor.id, reviewedAt: now };
      if (granted) await tx.userVerification.create({ data: { ...where, ...reviewed } });
      else
        await tx.userVerification.updateMany({ where, data: { status: 'rejected', ...reviewed } });
      await this.decided(tx, actor, id, granted ? 'grant_badge' : 'revoke_badge', note, now);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.badgeChanged,
          actorId: actor.id,
          entity: 'user',
          entityId: id,
          diff: { badge, granted },
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  /** A case of its own: an open one about something else stays open. */
  private async decided(
    tx: Tx,
    actor: StaffActor,
    userId: string,
    action: string,
    note: string | undefined,
    now: Date,
  ): Promise<void> {
    const caseId = await this.cases.openByStaff(tx, { targetType: 'user', targetId: userId });
    await this.cases.addAction(tx, caseId, { action, actorId: actor.id, note });
    await this.cases.close(tx, caseId, { decision: action, decidedBy: actor.id }, now);
  }

  private async lock(tx: Tx, id: string): Promise<User & { status: keyof typeof SEVERITY }> {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.status === 'deleted') throw userNotFound();
    return { ...user, status: user.status };
  }

  /** Other accounts used on the same devices. */
  async linkedAccounts(id: string): Promise<AdminUser['linkedAccounts']> {
    const shared = await this.prisma.$queryRaw<{ userId: string; devices: number }[]>`
      SELECT other.user_id AS "userId", count(*)::int AS devices
      FROM device_fingerprints mine
      JOIN device_fingerprints other USING (device_id)
      WHERE mine.user_id = ${id}::uuid AND other.user_id <> mine.user_id
      GROUP BY other.user_id ORDER BY devices DESC, other.user_id LIMIT ${LINKED_SHOWN}`;
    const users = await this.prisma.user.findMany({
      where: { id: { in: shared.map((row) => row.userId) } },
      select: USER_REF_SELECT,
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    return shared.flatMap(({ userId, devices }) => {
      const user = byId.get(userId);
      return user ? [{ ...toUserRef(user), sharedDevices: devices }] : [];
    });
  }
}

const userNotFound = () => new AppError(ERROR_CODES.NOT_FOUND, 'User not found');
