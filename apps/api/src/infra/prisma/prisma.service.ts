import { Injectable } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { InjectConfig } from '../../config/config.module.js';
import { PrismaClient } from '../../generated/prisma/client.js';

import type { AppConfig } from '../../config/env.js';
import type { OnModuleDestroy } from '@nestjs/common';

/**
 * The application's Prisma Client. Connects lazily on first query (a down
 * database shows up in /health/ready instead of crashing boot) and closes its
 * pool on shutdown (app.enableShutdownHooks()).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@InjectConfig() config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
