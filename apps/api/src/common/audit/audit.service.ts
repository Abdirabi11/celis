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
