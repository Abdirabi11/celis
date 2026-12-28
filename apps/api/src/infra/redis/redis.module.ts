import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Redis } from 'ioredis';

import { APP_CONFIG } from '../../config/config.module.js';

import { redisOptionsFromUrl } from './redis-options.js';

import type { AppConfig } from '../../config/env.js';
import type { OnApplicationShutdown } from '@nestjs/common';

/** Injection token for the shared ioredis client (cache, rate limits, OTP throttling). */
export const REDIS = Symbol('REDIS');

export const InjectRedis = (): ParameterDecorator => Inject(REDIS);

export function createRedisClient(config: Pick<AppConfig, 'redisUrl'>): Redis {
  return new Redis({
    ...redisOptionsFromUrl(config.redisUrl),
    connectionName: 'celis-api',
    // Fail fast so a Redis outage degrades requests instead of hanging them.
    maxRetriesPerRequest: 1,
    connectTimeout: 5_000,
  });
}

@Injectable()
class RedisLifecycle implements OnApplicationShutdown {
  private readonly logger = new Logger('Redis');
  private lastErrorLoggedAt = 0;

  constructor(@InjectRedis() private readonly redis: Redis) {
    // Without a listener ioredis prints every reconnect error; log at most once a minute.
    redis.on('error', (error: Error) => {
      const now = Date.now();
      if (now - this.lastErrorLoggedAt < 60_000) return;
      this.lastErrorLoggedAt = now;
      this.logger.warn(`Redis connection error: ${error.message}`);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'end') return;
    await this.redis.quit().catch(() => {
      this.redis.disconnect();
    });
  }
}

@Global()
@Module({
  providers: [
    { provide: REDIS, inject: [APP_CONFIG], useFactory: createRedisClient },
    RedisLifecycle,
  ],
  exports: [REDIS],
})
export class RedisModule {}
