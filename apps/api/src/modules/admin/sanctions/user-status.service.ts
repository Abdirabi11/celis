import { Injectable } from '@nestjs/common';

import type { ModerationReasonCode } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { queueNotifications } from '../../../common/events/notification-events.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { ListingEventsService } from '../../listings/index.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { Prisma, User } from '../../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

export interface StatusChange {
  status: 'active' | 'limited' | 'suspended' | 'banned';
  /** null: no end. */
  until?: Date | null;
  /** Where the restriction comes from. Only strikes are lifted when a strike is revoked. */
  origin?: 'strikes' | 'staff';
  reasonCode?: ModerationReasonCode | undefined;
  /** null: a background job. */
  actor: StaffActor | null;
}

const isVisible = (status: User['status']) => status === 'active' || status === 'limited';

/** Writes users.status. The caller has locked the user row. */
@Injectable()
export class UserStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly listingEvents: ListingEventsService,
  ) {}

  async set(tx: Tx, user: User, change: StatusChange): Promise<void> {
    const { status, until = null, origin, reasonCode, actor } = change;
    await tx.user.update({
      where: { id: user.id },
      data: {
        status,
        statusUntil: until,
        statusReason: status === 'active' ? null : (origin ?? 'staff'),
      },
    });
    if (isVisible(user.status) !== isVisible(status)) {
      const online = await tx.listing.findMany({
        where: { sellerId: user.id, status: 'active' },
        select: { id: true, status: true },
      });
      // The search index leaves out sellers who are suspended or banned.
      await this.listingEvents.changed(tx, 'updated', online);
    }
    const message = { userId: user.id, reasonCode };
    if (status === 'limited' || status === 'suspended') {
      await queueNotifications(tx, `account.${status}`, [
        { ...message, until: until?.toISOString() ?? null, origin: origin ?? 'staff' },
      ]);
    } else if (status === 'banned') {
      await queueNotifications(tx, 'account.banned', [message]);
    } else {
      await queueNotifications(tx, 'account.restored', [message]);
    }
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.userStatusChanged,
        actorId: actor?.id ?? null,
        entity: 'user',
        entityId: user.id,
        diff: {
          from: user.status,
          to: status,
          until: until?.toISOString() ?? null,
          origin: origin ?? (actor ? 'staff' : 'expired'),
          ...(reasonCode === undefined ? {} : { reasonCode }),
        },
        ip: actor?.ip ?? null,
      },
      tx,
    );
  }

  /** Limits and suspensions whose time is over. Safe to repeat. Returns how many. */
  async liftExpired(now = new Date()): Promise<number> {
    const isOver: Prisma.UserWhereInput = {
      status: { in: ['limited', 'suspended'] },
      statusUntil: { lte: now },
    };
    const due = await this.prisma.user.findMany({ where: isOver, select: { id: true } });
    let lifted = 0;
    for (const { id } of due) {
      lifted += await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
        // A moderator may have changed it since.
        const user = await tx.user.findFirst({ where: { ...isOver, id } });
        if (!user) return 0;
        await this.set(tx, user, { status: 'active', actor: null });
        return 1;
      });
    }
    return lifted;
  }
}
