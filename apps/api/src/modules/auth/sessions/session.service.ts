import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

import { ERROR_CODES } from '@celis/contracts';
import type { Platform, SessionInfo } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { uuidv7 } from '../../../common/ids/uuidv7.js';
import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InjectRedis } from '../../../infra/redis/redis.module.js';
import { generateRefreshToken, hashRefreshToken } from '../tokens/token.service.js';

import { decideRefresh } from './refresh-decision.js';

import type { AppConfig } from '../../../config/env.js';
import type { Prisma, Session, User } from '../../../generated/prisma/client.js';
import type { RevokeReason } from './refresh-decision.js';

const DAY_MS = 86_400_000;

/** Redis marker for a revoked family: access tokens of that family stop working at once. */
export const revokedFamilyKey = (familyId: string): string => `auth:revoked-family:${familyId}`;

export interface SessionContext {
  deviceId: string;
  platform: Platform;
  appVersion?: string | undefined;
  ip?: string | undefined;
}

export interface IssuedSession {
  sessionId: string;
  familyId: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

export interface RotatedSession extends IssuedSession {
  user: User;
  twoFactorAt: Date | null;
}

type Tx = Prisma.TransactionClient;

/**
 * Refresh-token sessions, one family per login per device (blueprint §3.2).
 * Each refresh revokes the presented row and inserts its successor; replaying
 * a rotated token revokes the whole family.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger('Sessions');
  private readonly refreshTtlMs: number;
  private readonly accessTtlSec: number;

  constructor(
    private readonly prisma: PrismaService,
    @InjectRedis() private readonly redis: Redis,
    private readonly audit: AuditService,
    @InjectConfig() config: AppConfig,
  ) {
    this.refreshTtlMs = config.auth.refreshTokenTtlDays * DAY_MS;
    this.accessTtlSec = config.auth.jwt.accessTokenTtlSec;
  }

  /**
   * Starts a new family for a login. Any live family of this user on this
   * device is revoked first (one session per device).
   */
  async create(
    tx: Tx,
    userId: string,
    context: SessionContext,
    now = new Date(),
  ): Promise<IssuedSession> {
    const previous = await tx.session.findMany({
      where: { userId, deviceId: context.deviceId, revokedAt: null },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    await this.revokeFamilies(
      tx,
      previous.map((row) => row.familyId),
      'new_login',
      now,
    );
    return this.insert(tx, userId, uuidv7(now.getTime()), context, now);
  }

  /** Exchanges a refresh token for its successor. Throws REFRESH_TOKEN_INVALID on any problem. */
  async rotate(
    refreshToken: string,
    context: Pick<SessionContext, 'deviceId' | 'ip'>,
    now = new Date(),
  ): Promise<RotatedSession> {
    const presented = await this.prisma.session.findUnique({
      where: { refreshTokenHash: hashRefreshToken(refreshToken) },
      select: { id: true, familyId: true },
    });
    if (!presented) throw invalidRefreshToken();

    // Decide under the family lock, so a concurrent refresh, logout or theft
    // revocation is either fully visible here or waits for this rotation.
    const result = await this.prisma.$transaction(async (tx) => {
      await lockFamily(tx, presented.familyId);
      const session = await tx.session.findUnique({
        where: { id: presented.id },
        include: { user: true },
      });
      const decision = decideRefresh(session, context.deviceId, now);
      if (!session || decision === 'reject') return null;
      if (decision === 'reuse' || decision === 'device_mismatch') {
        await this.handleTheft(tx, session, decision, context, now);
        return null;
      }

      const next = await this.insert(
        tx,
        session.userId,
        session.familyId,
        {
          deviceId: session.deviceId,
          platform: session.platform as SessionContext['platform'],
          appVersion: session.appVersion ?? undefined,
          ip: context.ip,
        },
        now,
        session.twoFactorAt,
      );
      await tx.session.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'rotated' satisfies RevokeReason,
          replacedById: next.sessionId,
        },
      });
      return { ...next, user: session.user, twoFactorAt: session.twoFactorAt };
    });
    // Thrown after the commit: throwing inside would roll back a theft revocation.
    if (!result) throw invalidRefreshToken();
    return result;
  }

  /** Logout on this device: revokes the family the access token belongs to. */
  async revokeFamily(familyId: string, reason: RevokeReason, now = new Date()): Promise<void> {
    await this.prisma.$transaction((tx) => this.revokeFamilies(tx, [familyId], reason, now));
  }

  /** Logout everywhere: revokes every live family of the user. Returns how many. */
  async revokeAllForUser(userId: string, reason: RevokeReason, now = new Date()): Promise<number> {
    return this.prisma.$transaction((tx) => this.revokeAll(tx, userId, reason, now));
  }

  /** Account deletion: ends every session and removes device and network details from the rows. */
  async eraseForUser(tx: Tx, userId: string, now: Date): Promise<void> {
    await this.revokeAll(tx, userId, 'account_deleted', now);
    await tx.session.updateMany({
      where: { userId },
      data: { ip: null, deviceId: 'deleted', appVersion: null },
    });
  }

  /** The user's live sessions, most recently used first. */
  async listForUser(
    userId: string,
    currentFamilyId: string,
    now = new Date(),
  ): Promise<SessionInfo[]> {
    // A family has at most one live row; it was created by the latest refresh.
    const live = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    const starts = await this.prisma.session.groupBy({
      by: ['familyId'],
      where: { familyId: { in: live.map((row) => row.familyId) } },
      _min: { createdAt: true },
    });
    const startOf = new Map(starts.map((row) => [row.familyId, row._min.createdAt]));
    return live.map((row) => ({
      id: row.familyId,
      platform: row.platform as Platform,
      appVersion: row.appVersion,
      ip: row.ip,
      signedInAt: (startOf.get(row.familyId) ?? row.createdAt).toISOString(),
      lastActiveAt: row.createdAt.toISOString(),
      isCurrent: row.familyId === currentFamilyId,
    }));
  }

  /** Ends one of the user's own sessions. False if it is not theirs or already ended. */
  async revokeOwned(userId: string, familyId: string, now = new Date()): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lockFamily(tx, familyId);
      const live = await tx.session.count({ where: { userId, familyId, revokedAt: null } });
      if (live === 0) return false;
      await this.revokeFamilies(tx, [familyId], 'user_revoked', now);
      return true;
    });
  }

  /** The login passed the second factor. Later refreshes keep it. */
  async markTwoFactor(tx: Tx, familyId: string, now: Date): Promise<void> {
    await lockFamily(tx, familyId);
    await tx.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { twoFactorAt: now },
    });
  }

  async isFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.redis.exists(revokedFamilyKey(familyId))) === 1;
  }

  /** Ends every session, as part of a transaction that has locked the user. Returns how many. */
  async revokeAll(tx: Tx, userId: string, reason: RevokeReason, now: Date): Promise<number> {
    const live = await tx.session.findMany({
      where: { userId, revokedAt: null },
      select: { familyId: true },
      distinct: ['familyId'],
    });
    const families = live.map((row) => row.familyId);
    await this.revokeFamilies(tx, families, reason, now);
    return families.length;
  }

  private async handleTheft(
    tx: Tx,
    session: Pick<Session, 'id' | 'userId' | 'familyId'>,
    kind: 'reuse' | 'device_mismatch',
    context: Pick<SessionContext, 'deviceId' | 'ip'>,
    now: Date,
  ): Promise<void> {
    const { userId, familyId } = session;
    const reason: RevokeReason = kind === 'reuse' ? 'reuse_detected' : 'device_mismatch';
    await this.revokeFamilies(tx, [familyId], reason, now);
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.tokenReuse,
        actorId: userId,
        entity: 'session_family',
        entityId: familyId,
        diff: { reason, presentedSessionId: session.id, presentedByDeviceId: context.deviceId },
        ip: context.ip ?? null,
      },
      tx,
    );
    this.logger.warn({ userId, familyId, reason }, 'Refresh token reuse: session family revoked');
  }

  private async revokeFamilies(
    tx: Tx,
    familyIds: string[],
    reason: RevokeReason,
    now: Date,
  ): Promise<void> {
    if (familyIds.length === 0) return;
    // Sorted, so two transactions locking the same families cannot deadlock.
    for (const familyId of [...familyIds].sort()) await lockFamily(tx, familyId);
    await tx.session.updateMany({
      where: { familyId: { in: familyIds }, revokedAt: null },
      data: { revokedAt: now, revokedReason: reason },
    });
    // Outstanding access tokens live at most accessTtlSec: block them that long.
    const pipeline = this.redis.multi();
    for (const familyId of familyIds) {
      pipeline.set(revokedFamilyKey(familyId), reason, 'EX', this.accessTtlSec);
    }
    await pipeline.exec();
  }

  private async insert(
    tx: Tx,
    userId: string,
    familyId: string,
    context: SessionContext,
    now: Date,
    twoFactorAt: Date | null = null,
  ): Promise<IssuedSession> {
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(now.getTime() + this.refreshTtlMs);
    const row = await tx.session.create({
      data: {
        userId,
        familyId,
        deviceId: context.deviceId,
        refreshTokenHash: hashRefreshToken(refreshToken),
        platform: context.platform,
        appVersion: context.appVersion ?? null,
        ip: context.ip ?? null,
        twoFactorAt,
        expiresAt,
      },
      select: { id: true },
    });
    return { sessionId: row.id, familyId, refreshToken, refreshTokenExpiresAt: expiresAt };
  }
}

/**
 * Serialises every change to one session family until the transaction ends.
 * Without it, a revocation cannot see the successor row that a concurrent
 * refresh has inserted but not committed, and that token would stay valid.
 */
async function lockFamily(tx: Tx, familyId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${familyId}, 0))`;
}

function invalidRefreshToken(): AppError {
  return new AppError(
    ERROR_CODES.REFRESH_TOKEN_INVALID,
    'Refresh token is invalid. Sign in again.',
  );
}
