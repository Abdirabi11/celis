import { Injectable } from '@nestjs/common';

import type { ModerationSource, Prisma, TargetType } from '../../generated/prisma/client.js';

export interface NewModerationCase {
  targetType: TargetType;
  targetId: string;
  source: ModerationSource;
  /** 0–100; higher is reviewed first. */
  priority: number;
  details: Prisma.InputJsonObject;
}

/** Opens and closes review cases. Decisions arrive with the moderation backend (Prompt 11). */
@Injectable()
export class ModerationCasesService {
  /** One open case per target: new findings replace the details of the open one. */
  async open(tx: Prisma.TransactionClient, input: NewModerationCase): Promise<void> {
    const { targetType, targetId, ...findings } = input;
    const existing = await tx.moderationCase.findFirst({
      where: { targetType, targetId, decidedAt: null },
      select: { id: true, source: true, priority: true },
    });
    if (!existing) {
      await tx.moderationCase.create({ data: input });
      return;
    }
    await tx.moderationCase.update({
      where: { id: existing.id },
      data: {
        details: findings.details,
        priority: Math.max(existing.priority, findings.priority),
        // A user's report stays a report.
        ...(existing.source === 'report' ? {} : { source: findings.source }),
      },
    });
  }

  /**
   * The seller removed the listing: nothing is left to decide. Cases from user
   * reports stay open, so deleting a listing does not hide a scam.
   */
  async withdraw(
    tx: Prisma.TransactionClient,
    targetType: TargetType,
    targetIds: string[],
    now: Date,
  ): Promise<void> {
    await tx.moderationCase.updateMany({
      where: {
        targetType,
        targetId: { in: targetIds },
        decidedAt: null,
        source: { not: 'report' },
      },
      data: { decision: 'withdrawn', decidedAt: now },
    });
  }
}
