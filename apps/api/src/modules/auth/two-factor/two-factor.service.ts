import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES, TWO_FACTOR_TTL_SEC } from '@celis/contracts';
import type { TwoFactorSession, TwoFactorSetup } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { SessionService } from '../sessions/session.service.js';
import { TokenService } from '../tokens/token.service.js';
import { lockActiveUser } from '../verification/locks.js';

import {
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  matchTotp,
  base32,
  otpauthUrl,
} from './totp.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';
import type { AppConfig } from '../../../config/env.js';
import type { Tx } from '../verification/verification.js';

/** The second factor of staff: codes from an authenticator app. */
@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger('TwoFactor');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /** Makes a new secret. It counts from the first correct code on; until then this can be repeated. */
  async setup(user: AuthenticatedUser, ip: string): Promise<TwoFactorSetup> {
    const key = this.key();
    const secret = generateTotpSecret();
    await this.prisma.$transaction(async (tx) => {
      await lockActiveUser(tx, user.id);
      const existing = await tx.staffTotp.findUnique({ where: { userId: user.id } });
      if (existing?.enabledAt) {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          'Two-factor sign-in is already set up. Disable it first',
        );
      }
      const data = { secretEncrypted: encryptSecret(secret, key, user.id), lastStep: 0 };
      await tx.staffTotp.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data,
      });
      await this.record(tx, AUDIT_ACTIONS.twoFactorSetup, user.id, ip);
    });
    return { secret: base32(secret), otpauthUrl: otpauthUrl(secret, user.id.slice(-8)) };
  }

  /** Opens the admin API for this login. The first time it also switches the second factor on. */
  async verify(user: AuthenticatedUser, code: string, ip: string): Promise<TwoFactorSession> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const { enabledAt } = await this.useCode(tx, user.id, code, now);
      await this.sessions.markTwoFactor(tx, user.sessionFamilyId, now);
      const action = enabledAt ? AUDIT_ACTIONS.twoFactorVerified : AUDIT_ACTIONS.twoFactorEnabled;
      await this.record(tx, action, user.id, ip);
    });
    const access = await this.tokens.issueAccessToken(
      { sub: user.id, sid: user.sessionFamilyId, role: user.role, twoFactorAt: now },
      now,
    );
    return {
      accessToken: access.token,
      accessTokenExpiresIn: access.expiresIn,
      verifiedUntil: new Date(now.getTime() + TWO_FACTOR_TTL_SEC * 1000).toISOString(),
    };
  }

  /** Signs out everywhere: access tokens that passed the old factor must stop working. */
  async disable(user: AuthenticatedUser, code: string, ip: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.useCode(tx, user.id, code, now);
      await tx.staffTotp.delete({ where: { userId: user.id } });
      await this.record(tx, AUDIT_ACTIONS.twoFactorDisabled, user.id, ip);
      await this.sessions.revokeAll(tx, user.id, 'two_factor_disabled', now);
    });
  }

  private async useCode(tx: Tx, userId: string, code: string, now: Date) {
    const key = this.key();
    // Two requests with the same code: the second one waits here and then fails.
    await lockActiveUser(tx, userId);
    const totp = await tx.staffTotp.findUnique({ where: { userId } });
    if (!totp) throw new AppError(ERROR_CODES.CONFLICT, 'Set up two-factor sign-in first');
    const secret = decryptSecret(totp.secretEncrypted, key, userId);
    const step = matchTotp(secret, code, now, totp.lastStep);
    if (step === null)
      throw new AppError(ERROR_CODES.TWO_FACTOR_INVALID, 'The code is not correct');
    await tx.staffTotp.update({
      where: { userId },
      data: { lastStep: step, enabledAt: totp.enabledAt ?? now },
    });
    return totp;
  }

  private key(): Buffer {
    const { totpKey } = this.config.auth;
    if (!totpKey) {
      this.logger.error('TOTP_ENCRYPTION_KEY is not set: the admin API stays closed');
      throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Two-factor sign-in is not configured');
    }
    return totpKey;
  }

  private record(
    tx: Tx,
    action: (typeof AUDIT_ACTIONS)[
      'twoFactorSetup' | 'twoFactorEnabled' | 'twoFactorVerified' | 'twoFactorDisabled'],
    userId: string,
    ip: string,
  ): Promise<void> {
    return this.audit.record({ action, actorId: userId, entity: 'user', entityId: userId, ip }, tx);
  }
}
