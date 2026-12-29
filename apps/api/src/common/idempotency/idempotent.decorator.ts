import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiHeader, ApiResponse } from '@nestjs/swagger';

import { ErrorResponseSchema, IDEMPOTENCY_TTL_SEC } from '@celis/contracts';

export const IDEMPOTENT_METADATA = 'celis:idempotent';

export interface IdempotentOptions {
  /** The action, e.g. `report.create`. Keys of different actions do not meet. */
  scope: string;
  /** Refuse requests without a key. */
  required: boolean;
  /** How long the first response is repeated. */
  ttlSec: number;
}

/**
 * For POST routes that create something: a repeated request with the same
 * Idempotency-Key gets the first response again, and nothing happens twice.
 * Only successes are remembered. The route needs a signed-in user.
 */
export const Idempotent = (
  scope: string,
  {
    required = false,
    ttlSec = IDEMPOTENCY_TTL_SEC,
  }: Partial<Omit<IdempotentOptions, 'scope'>> = {},
): MethodDecorator =>
  applyDecorators(
    SetMetadata(IDEMPOTENT_METADATA, { scope, required, ttlSec } satisfies IdempotentOptions),
    ApiHeader({
      name: 'Idempotency-Key',
      required,
      description:
        'New for each action, the same for retries: 8 to 128 letters, digits, - or _. A UUID is a good choice.',
    }),
    ApiResponse({
      status: 409,
      standardSchema: ErrorResponseSchema,
      description: 'IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_IN_PROGRESS',
    }),
  );
