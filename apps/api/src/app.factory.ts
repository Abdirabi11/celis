import helmet from '@fastify/helmet';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

import {
  API_VERSION,
  DEVICE_ID_HEADER,
  IDEMPOTENCY_REPLAYED_HEADER,
  RATE_LIMIT_HEADERS,
  REQUEST_ID_HEADER,
} from '@celis/contracts';

import { AppModule } from './app.module.js';
import { resolveRequestId } from './common/logging/request-id.js';
import { assertSafeInput } from './common/validation/safe-input.js';
import { setupOpenApi } from './openapi/document.js';

import type { AppConfig } from './config/env.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { IncomingMessage } from 'node:http';

/** Routes served outside the /v1 prefix. */
export const UNVERSIONED_ROUTES = [
  { path: 'health/live', method: RequestMethod.GET },
  { path: 'health/ready', method: RequestMethod.GET },
  { path: 'metrics', method: RequestMethod.GET },
];

export function createFastifyAdapter(config: AppConfig): FastifyAdapter {
  return new FastifyAdapter({
    // JSON bodies are capped at 100 KB; media goes straight to R2 via presigned URLs.
    bodyLimit: config.bodyLimitBytes,
    trustProxy: config.trustProxy,
    // pino (via nestjs-pino) does the logging.
    logger: false,
    genReqId: (raw: IncomingMessage) => {
      const id = resolveRequestId(raw.headers[REQUEST_ID_HEADER]);
      // Write the normalised ID back so pino-http logs the same ID (logger.config.ts).
      raw.headers[REQUEST_ID_HEADER] = id;
      return id;
    },
  });
}

/** Routing that must match between the running app and the exported OpenAPI document. */
export function applyRouting(app: NestFastifyApplication): void {
  app.setGlobalPrefix(API_VERSION, { exclude: UNVERSIONED_ROUTES });
}

/**
 * Cross-cutting HTTP setup: logger, request ID header, security headers,
 * CORS allowlist, /v1 prefix, OpenAPI UI (non-production) and graceful shutdown.
 * Global filter, pipe and guards are registered in AppModule.
 */
export async function configureApp(app: NestFastifyApplication, config: AppConfig): Promise<void> {
  app.useLogger(app.get(Logger));
  app.flushLogs();

  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });
  fastify.addHook('preValidation', (request, _reply, done) => {
    assertSafeInput(request.query);
    assertSafeInput(request.body);
    done();
  });

  await app.register(helmet, {
    // The API returns JSON only. Swagger UI (non-production) needs inline scripts and styles.
    contentSecurityPolicy: config.docsEnabled
      ? false
      : { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      DEVICE_ID_HEADER,
      REQUEST_ID_HEADER,
    ],
    exposedHeaders: [
      REQUEST_ID_HEADER,
      RATE_LIMIT_HEADERS.limit,
      RATE_LIMIT_HEADERS.remaining,
      RATE_LIMIT_HEADERS.retryAfter,
      IDEMPOTENCY_REPLAYED_HEADER,
    ],
    maxAge: 600,
  });

  applyRouting(app);
  if (config.docsEnabled) setupOpenApi(app);
  app.enableShutdownHooks();
}

export async function createApp(config: AppConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(config),
    createFastifyAdapter(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { bufferLogs: true },
  );
  await configureApp(app, config);
  return app;
}
