import 'reflect-metadata';

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { Test } from '@nestjs/testing';

import { configureApp, createFastifyAdapter } from '../../src/app.factory.js';
import { AppModule } from '../../src/app.module.js';
import { loadConfig } from '../../src/config/env.js';

import type { AppConfig } from '../../src/config/env.js';
import type { Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { DestinationStream } from 'pino';

export const API_ROOT = join(import.meta.dirname, '..', '..');
export const ALLOWED_ORIGIN = 'https://web.celis.test';

/**
 * Config for e2e tests: apps/api/.env (local docker services) or the CI env,
 * with quiet logs and a known CORS allowlist. `overrides` replace env values.
 */
export function loadTestConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  const envFile = join(API_ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  return loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: ALLOWED_ORIGIN,
    ...overrides,
  });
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
  await configureApp(app, config);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
