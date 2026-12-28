import { generateKeyPairSync } from 'node:crypto';

import { NestFactory } from '@nestjs/core';

import { applyRouting, createFastifyAdapter } from '../app.factory.js';
import { AppModule } from '../app.module.js';
import { loadConfig } from '../config/env.js';

import { buildOpenApiDocument } from './document.js';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { OpenAPIObject } from '@nestjs/swagger';

/** Placeholder values: preview mode never instantiates providers, so nothing connects. */
const OFFLINE_ENV = {
  NODE_ENV: 'development',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://openapi:openapi@127.0.0.1:1/openapi',
  REDIS_URL: 'redis://127.0.0.1:1',
  MEILI_HOST: 'http://127.0.0.1:1',
  MEILI_MASTER_KEY: 'openapi-export-placeholder',
  S3_ENDPOINT: 'http://127.0.0.1:1',
  S3_ACCESS_KEY: 'openapi',
  S3_SECRET_KEY: 'openapi',
  S3_BUCKET_ORIGINALS: 'openapi-originals',
  S3_BUCKET_PUBLIC: 'openapi-public',
  // A throwaway key: nothing is signed during the export.
  JWT_PRIVATE_KEY: generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString(),
  JWT_KEY_ID: 'openapi-export',
  OTP_HMAC_SECRET: 'openapi-export-placeholder-secret-0000',
} satisfies NodeJS.ProcessEnv;

/**
 * Builds the OpenAPI document without any running service: Nest's preview
 * mode resolves the module graph and routes but instantiates no provider.
 */
export async function generateOpenApiDocument(): Promise<OpenAPIObject> {
  const config = loadConfig(OFFLINE_ENV);
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config),
    createFastifyAdapter(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { preview: true, logger: false, abortOnError: false },
  );
  try {
    applyRouting(app);
    return buildOpenApiDocument(app);
  } finally {
    await app.close();
  }
}

/** Stable serialisation used for openapi.json (and its drift test). */
export function serializeOpenApiDocument(document: OpenAPIObject): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}
