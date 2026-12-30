import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { AuditAction, CatalogConflict } from '@celis/contracts';

import { AuditService } from '../../common/audit/audit.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

import type { StaffActor } from '../../common/auth/staff.js';

export type Tx = Prisma.TransactionClient;

export interface CatalogEntry {
  action: AuditAction;
  entity: 'category' | 'category_attribute' | 'region' | 'city' | 'district';
  entityId: string | null;
  diff: Prisma.InputJsonObject;
}

/** One change to categories or places: who may see it, and what must happen around it. */
@Injectable()
export class CatalogEditor {
  private readonly logger = new Logger('CatalogEditor');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Runs one change in a transaction with its audit entry, one change at a time: two
   * moves together could make a loop. `publish` drops the cached lists afterwards. The
   * change is saved by then, so an unreachable cache is not an error of the request.
   */
  async change<T>(
    actor: StaffActor,
    run: (tx: Tx, log: (entry: CatalogEntry) => Promise<void>) => Promise<T>,
    publish: () => Promise<void>,
  ): Promise<T> {
    let result: T;
    try {
      result = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('catalog', 0))`;
        return run(tx, (entry) =>
          this.audit.record({ ...entry, actorId: actor.id, ip: actor.ip }, tx),
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw conflict('taken', 'This slug or key exists already');
        // Somebody used it between the check and the deletion.
        if (error.code === 'P2003') throw conflict('in_use', 'It is in use');
      }
      throw error;
    }
    try {
      await publish();
    } catch (error) {
      this.logger.warn({ err: error }, 'Could not drop cached lists; they expire within an hour');
    }
    return result;
  }
}

export const conflict = (reason: CatalogConflict, message: string, details: object = {}) =>
  new AppError(ERROR_CODES.CONFLICT, message, { details: { reason, ...details } });

export const notFound = (what: string) => new AppError(ERROR_CODES.NOT_FOUND, `${what} not found`);

export const invalid = (path: string, message: string) =>
  new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: [{ path, message, code: 'custom' }],
  });

/** The fields of `body` that differ, for the audit log. null: nothing changes. */
export function changesOf(
  before: object,
  body: object,
): { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject } | null {
  const old = before as Record<string, Prisma.InputJsonValue | null>;
  const keys = Object.entries(body)
    .filter(([key, value]) => value !== undefined && !sameJson(value, old[key]))
    .map(([key]) => key);
  if (keys.length === 0) return null;
  const pick = (from: object) =>
    Object.fromEntries(
      keys.map((key) => [key, (from as Record<string, Prisma.InputJsonValue>)[key] ?? null]),
    );
  return { before: pick(before), after: pick(body) };
}

/** Equal content; the order of object keys does not matter, the order of lists does. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameJson(left[key], right[key]));
}
