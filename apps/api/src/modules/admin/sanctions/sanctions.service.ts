import { Injectable } from '@nestjs/common';

import type { ModerationReasonCode } from '@celis/contracts';

import { DenyListService, SessionService } from '../../auth/index.js';
import { ModerationCasesService } from '../../moderation/index.js';

import { sanctionFor } from './strike-rules.js';
import { UserStatusService } from './user-status.service.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { Prisma, User } from '../../../generated/prisma/client.js';
import type { StatusChange } from './user-status.service.js';

type Tx = Prisma.TransactionClient;

/** Strikes, limits, suspensions and bans (blueprint §4.6 step 6). The caller has locked the user row. */
@Injectable()
export class SanctionsService {
  constructor(
    private readonly statuses: UserStatusService,
    private readonly sessions: SessionService,
    private readonly denyList: DenyListService,
    private readonly cases: ModerationCasesService,
  ) {}

  /** Changes the status and everything that follows from it: sessions and the deny list. */
  async setStatus(tx: Tx, user: User, change: StatusChange, now: Date): Promise<void> {
    await this.statuses.set(tx, user, change);
    if (change.status === 'banned') await this.denyList.add(tx, user.id);
    else if (user.status === 'banned') await this.denyList.remove(tx, user.id);
    // Last: it locks the sessions, and marks them as ended in Redis, which cannot be rolled back.
    if (change.status === 'banned' || change.status === 'suspended') {
      await this.sessions.revokeAll(tx, user.id, 'account_blocked', now);
    }
  }

  /** Returns how many strikes count now. */
  async strike(
    tx: Tx,
    user: User,
    input: { caseId: string; reasonCode: ModerationReasonCode; actor: StaffActor; now: Date },
  ): Promise<number> {
    const { caseId, reasonCode, actor, now } = input;
    await tx.userStrike.create({ data: { userId: user.id, caseId, reasonCode, createdAt: now } });
    await this.cases.addAction(tx, caseId, { action: 'strike', actorId: actor.id, reasonCode });
    const strikes = await this.activeStrikes(tx, user.id);
    const sanction = sanctionFor(strikes, now);
    if (sanction.status === 'active' || !isStricter(sanction, user)) return strikes.length;
    // The rules decide this, not the moderator. A limit that a moderator set stays theirs.
    const origin = user.statusReason === 'staff' ? 'staff' : 'strikes';
    const action = sanction.status === 'banned' ? 'ban' : 'limit';
    await this.cases.addAction(tx, caseId, { action, actorId: null, reasonCode });
    await this.setStatus(
      tx,
      user,
      { ...sanction, origin: sanction.status === 'banned' ? 'strikes' : origin, reasonCode, actor },
      now,
    );
    return strikes.length;
  }

  /** An appeal was accepted. Lifts what followed from the strike, never what a moderator decided. */
  async revokeStrike(
    tx: Tx,
    user: User,
    caseId: string,
    actor: StaffActor,
    now: Date,
  ): Promise<void> {
    const { count } = await tx.userStrike.updateMany({
      where: { caseId, revokedAt: null },
      data: { revokedAt: now },
    });
    if (count === 0 || user.statusReason !== 'strikes') return;
    const sanction = sanctionFor(await this.activeStrikes(tx, user.id), now);
    if (sanction.status === user.status) return;
    await this.setStatus(tx, user, { ...sanction, origin: 'strikes', actor }, now);
  }

  private async activeStrikes(tx: Tx, userId: string): Promise<Date[]> {
    const rows = await tx.userStrike.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return rows.map((row) => row.createdAt);
  }
}

function isStricter(
  sanction: { status: 'limited'; until: Date } | { status: 'banned' },
  user: User,
): boolean {
  if (sanction.status === 'banned') return user.status !== 'banned';
  if (user.status === 'active') return true;
  return (
    user.status === 'limited' && user.statusUntil !== null && user.statusUntil < sanction.until
  );
}
