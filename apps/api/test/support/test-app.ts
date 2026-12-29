import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { Test } from '@nestjs/testing';
import { Meilisearch } from 'meilisearch';

import { configureApp, createFastifyAdapter } from '../../src/app.factory.js';
import { AppModule } from '../../src/app.module.js';
import { loadConfig } from '../../src/config/env.js';

import { recordResponses } from './coverage.js';

import type { AppConfig } from '../../src/config/env.js';
import type { Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DestinationStream } from 'pino';

export const API_ROOT = join(import.meta.dirname, '..', '..');
export const ALLOWED_ORIGIN = 'https://web.celis.test';

/**
 * Config for e2e tests: the containers of services.ts, quiet logs and a known
 * CORS allowlist. `overrides` replace env values. Never reads a developer's .env.
 */
export function loadTestConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: ALLOWED_ORIGIN,
    // Never real messages.
    SMS_CONSOLE_ENABLED: 'true',
    EMAIL_CONSOLE_ENABLED: 'true',
    FCM_SERVICE_ACCOUNT: '',
    TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    // One per test file. Tests that start a worker call dropSearchIndex().
    MEILI_LISTINGS_INDEX: `test_${randomUUID()}`,
    ...overrides,
  });
}

/** Deletes the search index of a test, if a worker made one. */
export async function dropSearchIndex({ meili }: AppConfig): Promise<void> {
  const client = new Meilisearch({ host: meili.host, apiKey: meili.apiKey });
  // Deleting an index that does not exist is a failed task, not an exception.
  await client.deleteIndex(meili.listingsIndex).waitTask();
}

/** Boots the real AppModule (plus optional test-only controllers) exactly like main.ts. */
export async function createTestApp(
  config: AppConfig,
  extra: { controllers?: Type[]; logDestination?: DestinationStream } = {},
): Promise<NestFastifyApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot(config, { logDestination: extra.logDestination })],
    controllers: extra.controllers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    createFastifyAdapter(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { bufferLogs: true },
  );
  recordResponses(app);
  await configureApp(app, config);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
