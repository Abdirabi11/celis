import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import { buildLoggerParams } from './common/logging/logger.config.js';
import { ConfigModule } from './config/config.module.js';
import { PrismaModule } from './infra/prisma/prisma.module.js';
import { StorageModule } from './infra/storage/storage.module.js';
import { ListingExpiryModule } from './modules/listings/index.js';
import { MediaWorkerModule } from './modules/media-worker/index.js';

import type { AppConfig } from './config/env.js';
import type { DynamicModule } from '@nestjs/common';

/** Background jobs without HTTP. Add the processor modules of later prompts here. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        LoggerModule.forRoot(buildLoggerParams(config)),
        PrismaModule,
        StorageModule,
        MediaWorkerModule,
        ListingExpiryModule,
      ],
    };
  }
}
