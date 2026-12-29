import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';
import type { Prisma } from '../../../generated/prisma/client.js';

export interface PushTarget {
  id: string;
  token: string;
}

@Injectable()
export class PushTokensService {
  constructor(private readonly prisma: PrismaService) {}

  /** One token per account and device. A token moves with the person who signed in last. */
  async register(user: AuthenticatedUser, token: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // The session knows the device; a header could name somebody else's.
      const { deviceId, platform } = await this.deviceOf(tx, user);
      await tx.pushToken.deleteMany({
        where: { userId: user.id, deviceId, token: { not: token } },
      });
      const owner = { userId: user.id, deviceId, platform };
      await tx.pushToken.upsert({
        where: { token },
        create: { token, ...owner },
        update: owner,
      });
    });
  }

  /** Push off on this device. */
  async remove(user: AuthenticatedUser): Promise<void> {
    const { deviceId } = await this.deviceOf(this.prisma, user);
    await this.prisma.pushToken.deleteMany({ where: { userId: user.id, deviceId } });
  }

  /**
   * Devices where the user is signed in. Signing out ends push at once, whatever
   * ended the session. A session that ran out still counts: the app is still theirs.
   */
  reachable(userId: string): Promise<PushTarget[]> {
    return this.prisma.$queryRaw<PushTarget[]>`
      SELECT t.id, t.token FROM push_tokens t
      WHERE t.user_id = ${userId}::uuid AND EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.user_id = t.user_id AND s.device_id = t.device_id AND s.revoked_at IS NULL)
      ORDER BY t.id`;
  }

  /** FCM does not know the token any more. */
  async prune({ id, token }: PushTarget): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { id, token } });
  }

  private async deviceOf(tx: Prisma.TransactionClient, user: AuthenticatedUser) {
    const session = await tx.session.findFirst({
      where: { userId: user.id, familyId: user.sessionFamilyId, revokedAt: null },
      select: { deviceId: true, platform: true },
    });
    if (!session) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in again');
    return session;
  }
}
