import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';

import { ERROR_CODES, IDEMPOTENCY_REPLAYED_HEADER } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { IdempotencyStore } from './idempotency.store.js';

import type { Claim, IdempotencyRecord } from './idempotency.store.js';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Observable } from 'rxjs';

/** A repeated request waits this long for the first one. */
const WAIT_MS = 5_000;
const POLL_MS = 100;

const inProgress = () =>
  new AppError(ERROR_CODES.IDEMPOTENCY_IN_PROGRESS, 'The first request is still being handled', {
    headers: { 'Retry-After': '1' },
  });

/** Remembers and repeats the responses of @Idempotent routes. */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Idempotency');

  constructor(private readonly store: IdempotencyStore) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const { body, idempotency } = http.getRequest<FastifyRequest>();
    if (!idempotency) return next.handle();
    const { storeKey, ttlSec, isRepeat } = idempotency;
    const hash = createHash('sha256')
      .update(JSON.stringify(body ?? null))
      .digest('hex');

    let claim: Claim;
    try {
      claim = await this.store.claim(storeKey, hash);
    } catch (error) {
      // Without Redis the unique keys in the database still prevent duplicates.
      this.logger.error({ err: error }, 'Idempotency store unavailable');
      return next.handle();
    }

    if (claim.state === 'taken') {
      const first = await this.firstResponse(storeKey, hash, claim.record);
      void http.getResponse<FastifyReply>().header(IDEMPOTENCY_REPLAYED_HEADER, 'true');
      return of(JSON.parse(first));
    }

    const { token } = claim;
    try {
      // It was a repeat a moment ago, so no rate limit counted it: let the client ask again.
      if (isRepeat) throw inProgress();
      const response: unknown = await lastValueFrom(next.handle());
      await this.quietly(() =>
        this.store.finish(storeKey, { hash, token, body: JSON.stringify(response) }, ttlSec),
      );
      return of(response);
    } catch (error) {
      await this.quietly(() => this.store.release(storeKey, token));
      throw error;
    }
  }

  private async firstResponse(
    storeKey: string,
    hash: string,
    found: IdempotencyRecord,
  ): Promise<string> {
    const until = Date.now() + WAIT_MS;
    for (let record: IdempotencyRecord | null = found; record;) {
      if (record.hash !== hash) {
        throw new AppError(
          ERROR_CODES.IDEMPOTENCY_KEY_REUSED,
          'This Idempotency-Key was used for a different request',
        );
      }
      if (record.body !== undefined) return record.body;
      if (Date.now() >= until) break;
      await sleep(POLL_MS);
      record = await this.store.find(storeKey);
    }
    throw inProgress();
  }

  /** The work is done or has failed; Redis does not change that. */
  private async quietly(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.logger.error({ err: error }, 'Idempotency store unavailable');
    }
  }
}
