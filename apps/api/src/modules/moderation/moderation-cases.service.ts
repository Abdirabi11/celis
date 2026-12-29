import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';

import type {
  ModerationCase,
  ModerationSource,
  Prisma,
  TargetType,
} from '../../generated/prisma/client.js';

export interface NewModerationCase {
  targetType: TargetType;
  targetId: string;
  source: ModerationSource;
  /** 0–100; higher is reviewed first. */
  priority: number;
  details: Prisma.InputJsonObject;
}

export interface CaseDecision {
  decision: string;
  reasonCode?: string | undefined;
  decidedBy: string;
}

export interface CaseAction {
  action: string;
  /** null: a consequence of the rules, not somebody's own choice. */
  actorId: string | null;
  reasonCode?: string | undefined;
  note?: string | undefined;
}

type OpenCase = Pick<ModerationCase, 'id' | 'assignedTo' | 'assignedUntil'>;

/** Opens and closes review cases, and writes down what moderators did. */
@Injectable()
export class ModerationCasesService {
  /**
   * One open case per target: new findings are added to the open one, and replace
   * earlier ones of the same name. Appeals are always cases of their own. The caller
   * holds a lock on the target. Returns the case's ID.
   */
  async open(tx: Prisma.TransactionClient, input: NewModerationCase): Promise<string> {
    const { targetType, targetId, ...findings } = input;
    const existing = await tx.moderationCase.findFirst({
      where: { targetType, targetId, decidedAt: null, source: { not: 'appeal' } },
      select: { id: true, source: true, priority: true, details: true },
    });
    if (!existing) {
      const { id } = await tx.moderationCase.create({ data: input, select: { id: true } });
      return id;
    }
    await tx.moderationCase.update({
      where: { id: existing.id },
      data: {
        details: { ...(existing.details as Prisma.JsonObject | null), ...findings.details },
        priority: Math.max(existing.priority, findings.priority),
        // A user's report stays a report.
        ...(existing.source === 'report' ? {} : { source: findings.source }),
      },
    });
    return existing.id;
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

  /**
   * The open case about this target, locked, for the moderator who is about to
   * decide it. Refuses when a colleague has claimed it.
   */
  async lockOpen(
    tx: Prisma.TransactionClient,
    target: { targetType: TargetType; targetId: string },
    moderatorId: string,
    now: Date,
  ): Promise<OpenCase | null> {
    const found = await tx.moderationCase.findFirst({
      where: { ...target, decidedAt: null, source: { not: 'appeal' } },
      select: { id: true },
    });
    return found && this.lockById(tx, found.id, moderatorId, now);
  }

  /** Like `lockOpen`, by ID. null: there is no such case, or it was decided meanwhile. */
  async lockById(
    tx: Prisma.TransactionClient,
    id: string,
    moderatorId: string,
    now: Date,
  ): Promise<ModerationCase | null> {
    await tx.$queryRaw`SELECT 1 FROM moderation_cases WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.moderationCase.findUnique({ where: { id } });
    if (!row || row.decidedAt) return null;
    if (row.assignedTo !== moderatorId && row.assignedUntil && row.assignedUntil > now) {
      throw new AppError(ERROR_CODES.CASE_CLAIMED, 'Another moderator is working on this case', {
        details: { moderatorId: row.assignedTo, until: row.assignedUntil.toISOString() },
      });
    }
    return row;
  }

  /** For decisions nobody asked for: a case that `close` closes in the same transaction. */
  async openByStaff(
    tx: Prisma.TransactionClient,
    target: { targetType: TargetType; targetId: string },
  ): Promise<string> {
    const { id } = await tx.moderationCase.create({
      data: { ...target, source: 'staff', priority: 0, details: {} },
      select: { id: true },
    });
    return id;
  }

  async close(
    tx: Prisma.TransactionClient,
    caseId: string,
    { decision, reasonCode, decidedBy }: CaseDecision,
    now: Date,
  ): Promise<void> {
    await tx.moderationCase.update({
      where: { id: caseId },
      data: {
        decision,
        decisionReasonCode: reasonCode ?? null,
        decidedBy,
        decidedAt: now,
        assignedUntil: null,
      },
    });
  }

  /** The table is append-only: this is the only code that writes to it. */
  async addAction(
    tx: Prisma.TransactionClient,
    caseId: string,
    { action, actorId, reasonCode, note }: CaseAction,
  ): Promise<void> {
    await tx.moderationAction.create({
      data: { caseId, actorId, action, reasonCode: reasonCode ?? null, note: note ?? null },
    });
  }
}
