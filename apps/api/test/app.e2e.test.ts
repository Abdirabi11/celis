// End-to-end tests of the HTTP skeleton against real services: health, errors, validation, limits, rate limiting,
// device IDs, security headers, CORS and OpenAPI.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Body, Controller, Get, Post } from '@nestjs/common';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ErrorResponseSchema, ReadinessResponseSchema } from '@celis/contracts';
import type { ErrorResponse, ReadinessResponse } from '@celis/contracts';

import { Public } from '../src/common/auth/auth.decorators.js';
import { RateLimit } from '../src/common/rate-limit/index.js';
import { DeviceId } from '../src/common/request-context/request-context.js';
import { generateOpenApiDocument, serializeOpenApiDocument } from '../src/openapi/generate.js';

import { ALLOWED_ORIGIN, API_ROOT, createTestApp, loadTestConfig } from './support/test-app.js';

import type { AppConfig } from '../src/config/env.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const EchoSchema = z.object({
  name: z.string().min(2),
  count: z.number().int().positive(),
});
type EchoInput = z.infer<typeof EchoSchema>;

/** Test-only routes exercising the cross-cutting pipeline. Never part of the real app. */
@Public()
@Controller('e2e-test')
class ProbeController {
  @Post('echo')
  echo(@Body({ schema: EchoSchema }) body: EchoInput): EchoInput {
    return body;
  }

  @Get('limited')
  @RateLimit({ key: 'device', bucket: 'e2e-limited', limit: 2, windowSec: 60 })
  limited(): { ok: true } {
    return { ok: true };
  }

  @Get('device')
  device(@DeviceId() deviceId: string | undefined): { deviceId: string | null } {
    return { deviceId: deviceId ?? null };
  }

  @Get('boom')
  boom(): never {
    throw new Error('database password is hunter2');
  }
}

function errorOf(body: string): ErrorResponse['error'] {
  return ErrorResponseSchema.parse(JSON.parse(body)).error;
}

let config: AppConfig;
let app: NestFastifyApplication;
let redis: Redis;

beforeAll(async () => {
  config = loadTestConfig();
  app = await createTestApp(config, { controllers: [ProbeController] });
  redis = new Redis(config.redisUrl);
});

afterAll(async () => {
  const keys = await redis.keys('rl:e2e-*');
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
  await app.close();
});

describe('health', () => {
  it('GET /health/ready reports every dependency up over a real socket', async () => {
    const server = await createTestApp(config);
    try {
      await server.listen({ port: 0, host: '127.0.0.1' });
      const response = await fetch(`${await server.getUrl()}/health/ready`);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const body = ReadinessResponseSchema.parse(await response.json());
      expect(body.status).toBe('ok');
      for (const check of Object.values(body.checks)) expect(check.status).toBe('up');
    } finally {
      await server.close();
    }
  });

  it('GET /health/live answers without the /v1 prefix', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect((await app.inject({ method: 'GET', url: '/v1/health/live' })).statusCode).toBe(404);
  });

  it('GET /health/ready returns 503 and names the dependency that is down', async () => {
    const broken = await createTestApp(loadTestConfig({ MEILI_HOST: 'http://127.0.0.1:9' }));
    try {
      const response = await broken.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(503);
      const body: ReadinessResponse = ReadinessResponseSchema.parse(response.json());
      expect(body.status).toBe('error');
      expect(body.checks.search.status).toBe('down');
      expect(body.checks.search.error).toBeDefined();
      expect(body.checks.database.status).toBe('up');
    } finally {
      await broken.close();
    }
  });
});

describe('request IDs', () => {
  it('echoes a safe incoming X-Request-Id in the header and in errors', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/does-not-exist',
      headers: { 'x-request-id': 'e2e-request-0001' },
    });
    expect(response.headers['x-request-id']).toBe('e2e-request-0001');
    expect(errorOf(response.body).requestId).toBe('e2e-request-0001');
  });

  it('replaces an unsafe X-Request-Id with a fresh UUID', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'bad id with spaces' },
    });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('error envelope', () => {
  it('formats unknown routes as NOT_FOUND', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/does-not-exist' });
    expect(response.statusCode).toBe(404);
    expect(errorOf(response.body)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('hides unexpected errors behind INTERNAL_ERROR', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/e2e-test/boom' });
    expect(response.statusCode).toBe(500);
    expect(errorOf(response.body)).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(response.body).not.toContain('hunter2');
  });
});

describe('validation and body limits', () => {
  it('returns the Zod-parsed body when valid', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      payload: { name: 'Hodan', count: 2, extra: 'stripped' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ name: 'Hodan', count: 2 });
  });

  it('rejects an invalid body with VALIDATION_FAILED and per-field details', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      payload: { name: 'H', count: 0 },
    });
    expect(response.statusCode).toBe(400);
    const error = errorOf(response.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual([
      expect.objectContaining({ path: 'name', code: 'too_small' }),
      expect.objectContaining({ path: 'count', code: 'too_small' }),
    ]);
  });

  it('rejects malformed JSON with BAD_REQUEST', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"name": "Hodan",',
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response.body)).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Malformed JSON body',
    });
  });

  it('rejects JSON bodies over 100 KB with PAYLOAD_TOO_LARGE', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'x'.repeat(101 * 1024), count: 1 }),
    });
    expect(response.statusCode).toBe(413);
    expect(errorOf(response.body)).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it('accepts a JSON body just under 100 KB', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      payload: { name: 'x'.repeat(99 * 1024), count: 1 },
    });
    expect(response.statusCode).toBe(201);
  });

  it('rejects unsupported content types with UNSUPPORTED_MEDIA_TYPE', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/e2e-test/echo',
      headers: { 'content-type': 'application/xml' },
      payload: '<echo/>',
    });
    expect(response.statusCode).toBe(415);
    expect(errorOf(response.body)).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  });
});

describe('rate limiting (Redis sliding window)', () => {
  it('returns 429 with Retry-After once the limit is used up', async () => {
    const headers = { 'x-device-id': randomUUID() };
    const first = await app.inject({ method: 'GET', url: '/v1/e2e-test/limited', headers });
    expect(first.statusCode).toBe(200);
    expect(first.headers['ratelimit-limit']).toBe('2');
    expect(first.headers['ratelimit-remaining']).toBe('1');

    const second = await app.inject({ method: 'GET', url: '/v1/e2e-test/limited', headers });
    expect(second.statusCode).toBe(200);
    expect(second.headers['ratelimit-remaining']).toBe('0');

    const third = await app.inject({ method: 'GET', url: '/v1/e2e-test/limited', headers });
    expect(third.statusCode).toBe(429);
    const retryAfter = Number(third.headers['retry-after']);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(120);
    expect(third.headers['ratelimit-remaining']).toBe('0');
    expect(errorOf(third.body)).toMatchObject({
      code: 'RATE_LIMITED',
      details: { retryAfterSec: retryAfter },
    });
  });

  it('counts each device separately', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/e2e-test/limited',
      headers: { 'x-device-id': randomUUID() },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['ratelimit-remaining']).toBe('1');
  });

  it('does not limit routes without @RateLimit', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.headers['ratelimit-limit']).toBeUndefined();
  });
});

describe('device identity', () => {
  it('attaches a valid X-Device-Id (lower-cased) to the request', async () => {
    const id = randomUUID().toUpperCase();
    const response = await app.inject({
      method: 'GET',
      url: '/v1/e2e-test/device',
      headers: { 'x-device-id': id },
    });
    expect(response.json()).toEqual({ deviceId: id.toLowerCase() });
  });

  it('works without the header', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/e2e-test/device' });
    expect(response.json()).toEqual({ deviceId: null });
  });

  it('rejects a malformed X-Device-Id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/e2e-test/device',
      headers: { 'x-device-id': 'not-a-uuid' },
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response.body).code).toBe('INVALID_DEVICE_ID');
  });
});

describe('security headers and CORS', () => {
  it('sends helmet security headers', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': expect.stringContaining('max-age=') as string,
    });
  });

  it('allows origins on the allowlist, with the custom headers', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/v1/e2e-test/echo',
      headers: {
        origin: ALLOWED_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-device-id',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(response.headers['access-control-allow-headers']).toContain('x-device-id');
  });

  it('does not allow other origins', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: 'https://evil.example' },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('exposes request-ID and rate-limit headers to browsers', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { origin: ALLOWED_ORIGIN },
    });
    expect(response.headers['access-control-expose-headers']).toContain('Retry-After');
    expect(response.headers['access-control-expose-headers']).toContain('x-request-id');
  });
});

describe('OpenAPI', () => {
  it('serves the document at /docs/json outside production', async () => {
    const response = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(response.statusCode).toBe(200);
    const document = response.json<{
      paths: Record<string, unknown>;
      components: { schemas: Record<string, unknown> };
    }>();
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining(['/health/live', '/health/ready', '/v1/e2e-test/echo']),
    );
    expect(Object.keys(document.components.schemas)).toEqual(
      expect.arrayContaining(['ErrorResponse', 'ReadinessResponse']),
    );
  });

  it('does not serve /docs in production', async () => {
    const production = await createTestApp(
      loadTestConfig({
        NODE_ENV: 'production',
        CORS_ORIGINS: ALLOWED_ORIGIN,
        SMS_CONSOLE_ENABLED: 'false',
        HORMUUD_SMS_URL: 'https://hormuud.invalid/send',
        HORMUUD_SMS_USERNAME: 'celis',
        HORMUUD_SMS_PASSWORD: 'unused',
        HORMUUD_SMS_SENDER_ID: 'Celis',
        EMAIL_CONSOLE_ENABLED: 'false',
        RESEND_API_KEY: 'unused',
        EMAIL_FROM: 'Celis <login@celis.invalid>',
        MAGIC_LINK_URL: 'https://celis.invalid/auth/email',
        ADMIN_MAGIC_LINK_URL: 'https://admin.celis.invalid/login/email',
        WEB_BASE_URL: 'https://celis.invalid',
        MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.invalid',
      }),
    );
    try {
      expect((await production.inject({ method: 'GET', url: '/docs' })).statusCode).toBe(404);
      expect((await production.inject({ method: 'GET', url: '/docs/json' })).statusCode).toBe(404);
    } finally {
      await production.close();
    }
  });

  it('keeps the committed openapi.json in sync with the code (run `pnpm openapi:export`)', async () => {
    const committed = readFileSync(join(API_ROOT, 'openapi.json'), 'utf8');
    expect(serializeOpenApiDocument(await generateOpenApiDocument())).toBe(committed);
  });
});
