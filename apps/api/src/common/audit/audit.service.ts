import { Global, Injectable, Module } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service.js';

import type { Prisma } from '../../generated/prisma/client.js';

/** Stable audit action names. Add new ones; never rename (they are queried by admins). */
export const AUDIT_ACTIONS = {
  login: 'auth.login',
  logout: 'auth.logout',
  logoutAll: 'auth.logout_all',
  tokenReuse: 'auth.token_reuse',
  sessionRevoked: 'auth.session_revoked',
  identityLinked: 'auth.identity_linked',
  accountDeleted: 'account.deleted',
  accountExported: 'account.exported',
  trustChanged: 'trust.changed',
  twoFactorSetup: 'staff.two_factor_setup',
  twoFactorEnabled: 'staff.two_factor_enabled',
  twoFactorVerified: 'staff.two_factor_verified',
  twoFactorDisabled: 'staff.two_factor_disabled',
  caseClaimed: 'moderation.case_claimed',
  caseReleased: 'moderation.case_released',
  caseClosed: 'moderation.case_closed',
  listingDecided: 'moderation.listing_decided',
  userStatusChanged: 'moderation.user_status_changed',
  badgeChanged: 'moderation.badge_changed',
  reportResolved: 'moderation.report_resolved',
  appealDecided: 'moderation.appeal_decided',
  termCreated: 'moderation.term_created',
  termUpdated: 'moderation.term_updated',
  termDeleted: 'moderation.term_deleted',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export interface AuditEntry {
  action: AuditAction;
  actorId: string | null;
  entity: string;
  entityId?: string | null;
  /** Context for the event. Never put phone numbers, emails, codes or tokens here. */
  diff?: Prisma.InputJsonValue;
  ip?: string | null;
}

type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

/**
 * Writes the append-only audit log (audit_log). Pass a transaction client to
 * record the event atomically with the change it describes.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx: AuditWriter = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        action: entry.action,
        actorId: entry.actorId,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        ...(entry.diff === undefined ? {} : { diff: entry.diff }),
        ip: entry.ip ?? null,
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
