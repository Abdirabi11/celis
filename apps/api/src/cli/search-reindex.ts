// Rebuilds the search index from Postgres without downtime.
// Run with `pnpm --filter @celis/api search:reindex`.
import 'reflect-metadata';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { ConfigModule } from '../config/config.module.js';
import { loadConfigOrExit } from '../config/load-or-exit.js';
import { PrismaModule } from '../infra/prisma/prisma.module.js';
import { SearchClientModule } from '../infra/search/search.module.js';
import { ListingIndexer, SearchIndexerModule } from '../modules/search/index.js';

import type { AppConfig } from '../config/env.js';
import type { DynamicModule } from '@nestjs/common';

@Module({})
class ReindexModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: ReindexModule,
      imports: [
        ConfigModule.forRoot(config),
        PrismaModule,
        SearchClientModule,
        SearchIndexerModule,
      ],
    };
  }
}

async function main(): Promise<void> {
  const config = loadConfigOrExit();
  const app = await NestFactory.createApplicationContext(
    ReindexModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: ['warn', 'error'] },
  );
  try {
    const started = performance.now();
    const { indexed, rejected } = await app.get(ListingIndexer).rebuild();
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    process.stdout.write(
      `Index "${config.meili.listingsIndex}" rebuilt: ${String(indexed)} listings in ${seconds} s\n`,
    );
    for (const { id, error } of rejected) process.stderr.write(`Not indexed: ${id}: ${error}\n`);
    if (rejected.length > 0) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('Reindex failed, the old index stays in use:', error);
  process.exit(1);
});
