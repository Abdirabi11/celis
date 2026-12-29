import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';

import { InjectRedis } from '../../infra/redis/redis.module.js';

/** Frees the key when the process died in the middle of a request. */
const CLAIM_TTL_SEC = 60;

/** One key: being worked on (no `body`), or done. */
export interface IdempotencyRecord {
  /** Hash of the request. */
  hash: string;
  /** Who works on it. */
  token: string;
  /** JSON of the response. */
  body?: string;
}

export type Claim = { state: 'new'; token: string } | { state: 'taken'; record: IdempotencyRecord };

/** KEYS[1]: key, ARGV[1]: token. Deletes only our own claim. */
const RELEASE = `
local value = redis.call('GET', KEYS[1])
if value and cjson.decode(value).token == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

@Injectable()
export class IdempotencyStore {
  constructor(@InjectRedis() private readonly redis: Redis) {}

  async find(key: string): Promise<IdempotencyRecord | null> {
    const value = await this.redis.get(key);
    return value === null ? null : (JSON.parse(value) as IdempotencyRecord);
  }

  async claim(key: string, hash: string): Promise<Claim> {
    const token = randomUUID();
    // Twice, for a record that ends between the two commands.
    for (let attempt = 0; attempt < 2; attempt++) {
      const value = JSON.stringify({ hash, token } satisfies IdempotencyRecord);
      if ((await this.redis.set(key, value, 'EX', CLAIM_TTL_SEC, 'NX')) === 'OK') {
        return { state: 'new', token };
      }
      const record = await this.find(key);
      if (record) return { state: 'taken', record };
    }
    throw new Error('Could not claim the idempotency key');
  }

  async finish(key: string, record: Required<IdempotencyRecord>, ttlSec: number): Promise<void> {
    await this.redis.set(key, JSON.stringify(record), 'EX', ttlSec);
  }

  /** After a failure: the next request with this key starts again. */
  async release(key: string, token: string): Promise<void> {
    await this.redis.eval(RELEASE, 1, key, token);
  }
}
