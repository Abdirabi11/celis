import { Injectable } from '@nestjs/common';

import { ERROR_CODES, maskEmail, maskPhone } from '@celis/contracts';
import type { MaskedIdentity } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { TrustService } from '../../trust/index.js';
import { DenyListService } from '../deny-list/deny-list.service.js';
import { lockActiveUser, lockIdentityValue } from '../verification/locks.js';

import type { UserIdentity } from '../../../generated/prisma/client.js';
import type { RequestContext, Tx, VerifiedValue } from '../verification/verification.js';

export function toMaskedIdentity(identity: UserIdentity): MaskedIdentity {
  const { valueNormalized: value } = identity;
  return {
    id: identity.id,
    type: identity.type,
    maskedValue:
      identity.type === 'phone'
        ? maskPhone(value)
        : identity.type === 'email'
          ? maskEmail(value)
          : '•••',
    isPrimary: identity.isPrimary,
    verifiedAt: identity.verifiedAt?.toISOString() ?? null,
  };
}

/**
 * Phones and emails that can sign in to an account: at most one of each.
 *
 * See verification/locks.ts for the lock order.
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly trust: TrustService,
    private readonly denyList: DenyListService,
  ) {}

  async list(userId: string): Promise<MaskedIdentity[]> {
    const rows = await this.prisma.userIdentity.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toMaskedIdentity);
  }

  /** The user's own verified phone and email, unmasked. */
  async contacts(userId: string): Promise<{ phone: string | null; email: string | null }> {
    const rows = await this.prisma.userIdentity.findMany({
      where: { userId, type: { in: ['phone', 'email'] }, verifiedAt: { not: null } },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
    const first = (type: string) => rows.find((row) => row.type === type)?.valueNormalized ?? null;
    return { phone: first('phone'), email: first('email') };
  }

  /**
   * Adds a value the user has just proven to own. Accounts are never merged:
   * a value on another account is refused. Repeating a successful link is fine.
   */
  async attach(
    tx: Tx,
    userId: string,
    { type, value }: VerifiedValue,
    context: RequestContext,
    now: Date,
  ): Promise<void> {
    await this.denyList.assertAllowed(
      { ...(type === 'phone' ? { phone: value } : {}), deviceIds: [context.deviceId] },
      tx,
    );
    // OtpService and MagicLinkService hold the identity and user locks at this point.
    const existing = await tx.userIdentity.findUnique({ where: { valueNormalized: value } });
    if (existing && existing.userId !== userId) {
      throw new AppError(
        ERROR_CODES.IDENTITY_IN_USE,
        type === 'phone'
          ? 'This phone number belongs to another account'
          : 'This email address belongs to another account',
      );
    }
    if (existing) {
      if (!existing.verifiedAt) {
        await tx.userIdentity.update({ where: { id: existing.id }, data: { verifiedAt: now } });
        if (type === 'phone') await this.trust.recalculate(tx, userId, 'phone_verified', now);
      }
      return;
    }
    const others = await tx.userIdentity.findMany({ where: { userId } });
    if (others.some((identity) => identity.type === type)) {
      throw new AppError(
        ERROR_CODES.IDENTITY_ALREADY_LINKED,
        type === 'phone'
          ? 'This account already has a phone number'
          : 'This account already has an email address',
      );
    }
    await tx.userIdentity.create({
      data: {
        userId,
        type,
        valueNormalized: value,
        verifiedAt: now,
        isPrimary: !others.some((identity) => identity.isPrimary),
      },
    });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.identityLinked,
        actorId: userId,
        entity: 'user',
        entityId: userId,
        diff: { type },
        ip: context.ip ?? null,
      },
      tx,
    );
    if (type === 'phone') await this.trust.recalculate(tx, userId, 'phone_verified', now);
  }

  /**
   * Account deletion: removes every identity and every code or link request
   * that names one. Leaves the user row locked for the rest of the transaction.
   */
  async eraseForUser(tx: Tx, userId: string): Promise<void> {
    const known = await tx.userIdentity.findMany({ where: { userId } });
    // A sign-in with one of these values must finish before, or see none of them after.
    for (const value of known.map((row) => row.valueNormalized).sort()) {
      await lockIdentityValue(tx, value);
    }
    await lockActiveUser(tx, userId);
    // Read again: a link may have committed while we waited.
    const identities = await tx.userIdentity.findMany({ where: { userId } });
    await tx.otpRequest.deleteMany({
      where: {
        OR: [{ userId }, { identityValue: { in: identities.map((row) => row.valueNormalized) } }],
      },
    });
    await tx.userIdentity.deleteMany({ where: { userId } });
  }
}
