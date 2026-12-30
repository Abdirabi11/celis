import { Injectable } from '@nestjs/common';

import type { AuditLogPage, AuditLogQuery } from '@celis/contracts';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { dayStart } from '../sla/review-time.js';

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first. IDs are UUIDv7, so their order is the order of the events. */
  async list(query: AuditLogQuery): Promise<AuditLogPage> {
    const { actorId, action, entity, entityId, from, to, cursor, limit } = query;
    const rows = await this.prisma.auditLog.findMany({
      where: {
        actorId,
        action,
        entity,
        entityId,
        createdAt: {
          ...(from === undefined ? {} : { gte: dayStart(from) }),
          ...(to === undefined ? {} : { lt: dayStart(to, 1) }),
        },
        ...(cursor === undefined ? {} : { id: { lt: cursor } }),
      },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    // No relation: entries outlive the accounts they are about.
    const actorIds = page.flatMap((row) => (row.actorId === null ? [] : [row.actorId]));
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(actorIds)] } },
      select: { id: true, displayName: true, role: true },
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    return {
      entries: page.map((row) => {
        const actor = row.actorId === null ? undefined : byId.get(row.actorId);
        return {
          id: row.id,
          actor:
            row.actorId === null
              ? null
              : {
                  id: row.actorId,
                  displayName: actor?.displayName ?? null,
                  role: actor?.role ?? null,
                },
          action: row.action,
          entity: row.entity,
          entityId: row.entityId,
          diff: row.diff,
          ip: row.ip,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
