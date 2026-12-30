import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Redis } from 'ioredis';

import type { ApiLocale } from '@celis/contracts';

import { InjectRedis } from '../redis/redis.module.js';

import { createCachedBody } from './http-cache.js';

import type { CachedBody } from './http-cache.js';

export type ReferenceName = 'categories' | 'locations';

/** Bump when a response shape changes, so a deploy does not serve bodies cached by the old code. */
const SHAPE_VERSION = 1;
/** Also bounds staleness after changes made outside the API (e.g. the seed). */
const TTL_SEC = 3600;

/**
 * Redis cache for public reference lists that rarely change. Keys contain a
 * generation number; invalidating bumps it. A build that started before a
 * change therefore writes under the old generation, where nobody reads it.
 * If Redis is down, requests are answered from the database.
 */
@Injectable()
export class ReferenceCache {
  private readonly logger = new Logger('ReferenceCache');
  /** Builds in progress, so a cold cache costs one build per process, not one per request. */
  private readonly building = new Map<string, Promise<CachedBody>>();

  constructor(@InjectRedis() private readonly redis: Redis) {}

  async get(
    name: ReferenceName,
    locale: ApiLocale,
    build: () => Promise<unknown>,
  ): Promise<CachedBody> {
    let key: string | null;
    try {
      const generation = (await this.redis.get(generationKey(name))) ?? '0';
      key = `ref:${name}:v${String(SHAPE_VERSION)}:${generation}:${locale}`;
      const [etag, json, gzip, br] = await this.redis.hmgetBuffer(
        key,
        'etag',
        'json',
        'gzip',
        'br',
      );
      if (etag && json && gzip && br) return { etag: etag.toString(), json, gzip, br };
    } catch (error) {
      this.logger.warn({ err: error, name }, 'Reference cache unavailable, reading the database');
      key = null;
    }

    const flight = key ?? `uncached:${name}:${locale}`;
    let pending = this.building.get(flight);
    if (!pending) {
      pending = this.buildAndStore(key, build).finally(() => this.building.delete(flight));
      this.building.set(flight, pending);
    }
    return pending;
  }

  /** Call after the transaction that changed the data has committed. */
  async invalidate(name: ReferenceName): Promise<void> {
    await this.redis.incr(generationKey(name));
  }

  /** Counts the changes of all lists, for copies in memory. undefined: Redis cannot tell. */
  async version(): Promise<string | undefined> {
    try {
      const names: ReferenceName[] = ['categories', 'locations'];
      return (await this.redis.mget(names.map(generationKey))).map((v) => v ?? '0').join('.');
    } catch {
      return undefined;
    }
  }

  private async buildAndStore(
    key: string | null,
    build: () => Promise<unknown>,
  ): Promise<CachedBody> {
    const body = await createCachedBody(await build());
    if (key !== null) {
      try {
        await this.redis
          .multi()
          .hset(key, { ...body })
          .expire(key, TTL_SEC)
          .exec();
      } catch (error) {
        this.logger.warn({ err: error, key }, 'Could not store reference data in the cache');
      }
    }
    return body;
  }
}

function generationKey(name: ReferenceName): string {
  return `ref:${name}:generation`;
}

@Global()
@Module({ providers: [ReferenceCache], exports: [ReferenceCache] })
export class ReferenceCacheModule {}
