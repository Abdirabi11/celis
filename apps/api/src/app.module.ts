import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';

import { GlobalExceptionFilter } from './common/errors/global-exception.filter.js';
import { IdempotencyGuard } from './common/idempotency/idempotency.guard.js';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor.js';
import { IdempotencyModule } from './common/idempotency/idempotency.module.js';
import { buildLoggerParams } from './common/logging/logger.config.js';
import { RateLimitGuard, RateLimitModule } from './common/rate-limit/index.js';
import { DeviceIdGuard } from './common/request-context/device-id.guard.js';
import { ZodValidationPipe } from './common/validation/zod-validation.pipe.js';
import { ConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { EmailModule } from './infra/email/email.module.js';
import { PrismaModule } from './infra/prisma/prisma.module.js';
import { QueueModule } from './infra/queue/queue.module.js';
import { RedisModule } from './infra/redis/redis.module.js';
import { ReferenceCacheModule } from './infra/reference-cache/reference-cache.js';
import { SearchClientModule } from './infra/search/search.module.js';
import { StorageModule } from './infra/storage/storage.module.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { JwtAuthGuard, RolesGuard } from './modules/auth/index.js';
import { FEATURE_MODULES } from './modules/index.js';

import type { AppConfig } from './config/env.js';
import type { DynamicModule } from '@nestjs/common';
import type { DestinationStream } from 'pino';

export interface AppModuleOptions {
  /** Where logs go instead of stdout (tests). */
  logDestination?: DestinationStream;
}

@Module({})
export class AppModule {
  /** The config is validated once in main.ts (or supplied by tests) and passed in. */
  static forRoot(config: AppConfig, options: AppModuleOptions = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        LoggerModule.forRoot(buildLoggerParams(config, options.logDestination)),
        PrismaModule,
        RedisModule,
        ReferenceCacheModule,
        QueueModule,
        SearchClientModule,
        StorageModule,
        EmailModule,
        RateLimitModule,
        IdempotencyModule,
        HealthModule,
        MetricsModule,
        ...FEATURE_MODULES,
      ],
      providers: [
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        // Order matters: device ID → authentication → roles → repeated requests → rate limits
        // (rate limits key on the user, then the device, then the IP).
        { provide: APP_GUARD, useClass: DeviceIdGuard },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useExisting: RolesGuard },
        { provide: APP_GUARD, useExisting: IdempotencyGuard },
        { provide: APP_GUARD, useExisting: RateLimitGuard },
        { provide: APP_INTERCEPTOR, useExisting: IdempotencyInterceptor },
      ],
    };
  }
}
