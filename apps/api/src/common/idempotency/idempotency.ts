import { createHash } from 'node:crypto';

import { createParamDecorator } from '@nestjs/common';

import { ERROR_CODES, IDEMPOTENCY_KEY_HEADER, IdempotencyKeySchema } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import type { Prisma } from '../../generated/prisma/client.js';
import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

export function parseIdempotencyKey(header: string | string[] | undefined): string {
  const parsed = IdempotencyKeySchema.safeParse(header);
  if (!parsed.success) {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
      'Send an Idempotency-Key header (8 to 128 letters, digits, - or _)',
    );
  }
  return parsed.data;
}

/** Route-handler parameter: the request's Idempotency-Key. Rejects requests without one. */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string =>
    parseIdempotencyKey(
      context.switchToHttp().getRequest<FastifyRequest>().headers[IDEMPOTENCY_KEY_HEADER],
    ),
);

export interface IdempotentRequest {
  userId: string;
  key: string;
  /** The action, e.g. `listing.create`. */
  scope: string;
  /** The validated request body. */
  body: unknown;
}

/**
 * Claims a key for `resourceId`, inside the transaction that creates the
 * resource. Returns null for a new key, or the ID created by the earlier
 * request. A simultaneous request with the same key waits here until the first
 * one commits (or takes over if it fails).
 */
export async function claimIdempotencyKey(
  tx: Prisma.TransactionClient,
  request: IdempotentRequest,
  resourceId: string,
): Promise<string | null> {
  const { userId, scope, key } = request;
  const requestHash = createHash('sha256').update(JSON.stringify(request.body)).digest('hex');
  const { count } = await tx.idempotencyKey.createMany({
    data: [{ userId, scope, key, requestHash, resourceId }],
    skipDuplicates: true,
  });
  if (count === 1) return null;
  const earlier = await tx.idempotencyKey.findUniqueOrThrow({
    where: { userId_scope_key: { userId, scope, key } },
  });
  if (earlier.requestHash !== requestHash) {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_KEY_REUSED,
      'This Idempotency-Key was used for a different request',
    );
  }
  return earlier.resourceId;
}
