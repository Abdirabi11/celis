import { Global, Module } from '@nestjs/common';

import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitStore, RedisRateLimitStore } from './rate-limit.store.js';

/**
 * Provides the Redis-backed {@link RateLimitStore} (also usable directly by
 * services, e.g. OTP limits per phone number) and the guard. The guard is
 * registered globally in AppModule, after DeviceIdGuard.
 */
@Global()
@Module({
  providers: [{ provide: RateLimitStore, useClass: RedisRateLimitStore }, RateLimitGuard],
  exports: [RateLimitStore, RateLimitGuard],
})
export class RateLimitModule {}
