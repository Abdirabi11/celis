import { Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ERROR_CODES, IDEMPOTENCY_KEY_HEADER } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { parseIdempotencyKey } from './idempotency.js';
import { IdempotencyStore } from './idempotency.store.js';
import { IDEMPOTENT_METADATA } from './idempotent.decorator.js';

import type { IdempotentOptions } from './idempotent.decorator.js';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    idempotency?: {
      /** Redis key. */
      storeKey: string;
      ttlSec: number;
      /** An earlier request used the key: this one creates nothing and is not counted. */
      isRepeat: boolean;
    };
  }
}

/**
 * Global guard, after authentication and before the rate limits: a retry on a
 * bad connection must not use up the limit, or fail because it is used up.
 */
@Injectable()
export class IdempotencyGuard implements CanActivate {
  private readonly logger = new Logger('Idempotency');

  constructor(
    private readonly reflector: Reflector,
    private readonly store: IdempotencyStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const options = this.reflector.get<IdempotentOptions | undefined>(
      IDEMPOTENT_METADATA,
      context.getHandler(),
    );
    if (!options) return true;
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const header = request.headers[IDEMPOTENCY_KEY_HEADER];
    if (header === undefined && !options.required) return true;
    const key = parseIdempotencyKey(header);
    if (!request.user) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');

    const storeKey = `idem:${request.user.id}:${options.scope}:${key}`;
    let isRepeat = false;
    try {
      isRepeat = (await this.store.find(storeKey)) !== null;
    } catch (error) {
      this.logger.error({ err: error }, 'Idempotency store unavailable');
    }
    request.idempotency = { storeKey, ttlSec: options.ttlSec, isRepeat };
    return true;
  }
}
