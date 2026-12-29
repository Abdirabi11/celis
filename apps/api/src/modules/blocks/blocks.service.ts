import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { TrustService } from '../trust/index.js';

/**
 * Blocking (blueprint §4.5). A blocked user cannot see the blocker's listings or
 * get their number. They are not told: everything looks as if it did not exist.
 */
@Injectable()
export class BlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trust: TrustService,
  ) {}

  /** Safe to repeat. */
  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) {
      throw new AppError(ERROR_CODES.SELF_ACTION_NOT_ALLOWED, 'You cannot block yourself');
    }
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: blockedId, status: { not: 'deleted' } },
        select: { id: true },
      });
      if (!user) throw new AppError(ERROR_CODES.NOT_FOUND, 'User not found');
      const { count } = await tx.block.createMany({
        data: { blockerId, blockedId },
        skipDuplicates: true,
      });
      if (count > 0) await this.trust.recalculate(tx, blockedId, 'block_received');
    });
  }

  /** Safe to repeat. */
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.block.deleteMany({ where: { blockerId, blockedId } });
      if (count > 0) await this.trust.recalculate(tx, blockedId, 'block_removed');
    });
  }

  async hasBlocked(blockerId: string, blockedId: string): Promise<boolean> {
    const block = await this.prisma.block.findUnique({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      select: { blockerId: true },
    });
    return block !== null;
  }

  /** Users whose listings this user must not see. */
  async blockersOf(userId: string): Promise<string[]> {
    const rows = await this.prisma.block.findMany({
      where: { blockedId: userId },
      select: { blockerId: true },
    });
    return rows.map((row) => row.blockerId);
  }
}
