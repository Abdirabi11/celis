// Rules that hold for every endpoint, read from openapi.json, so that a new route
// cannot forget them: sign-in, input checks, ownership, rate limits, repeated requests.
// Throwaway Postgres database and Redis database index 5 (flushed).
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ListingSchema, UploadUrlResponseSchema } from '@celis/contracts';
import type { ErrorResponse, ValidationIssue } from '@celis/contracts';

import { GENERAL_LIMITS } from '../src/common/rate-limit/index.js';
import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';

import { addListing, findPlace, signUp } from './support/actors.js';
import { PUBLIC_WITH_TOKEN, readOperations } from './support/coverage.js';
import { makeStaff } from './support/staff.js';
import { API_ROOT, createTestApp, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { Actor, Place } from './support/actors.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const OPERATIONS = readOperations().map(({ name, operation }) => {
  const [method = '', path = ''] = name.split(' ');
  return { name, method: method as Method, path, operation };
});
const named = (filter: (operation: (typeof OPERATIONS)[number]) => boolean) =>
  OPERATIONS.filter(filter).map((operation) => [operation.name, operation] as const);

let app: NestFastifyApplication;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let place: Place;
let owner: Actor;
let stranger: Actor;
let admin: Actor;

/** A new address in 198.18.0.0/15 for each request, unless one is given. */
let address = 0;
const nextAddress = () => `198.18.${String((++address >> 8) & 255)}.${String(address & 255)}`;

const send = (
  actor: Actor | null,
  method: Method,
  path: string,
  options: { body?: unknown; headers?: Record<string, string> } = {},
) =>
  app.inject({
    method,
    url: path,
    headers: {
      'x-device-id': actor?.deviceId ?? randomUUID(),
      'x-forwarded-for': nextAddress(),
      'idempotency-key': randomUUID(),
      ...(actor ? { authorization: `Bearer ${actor.token}` } : {}),
      ...options.headers,
    },
    ...(options.body === undefined ? {} : { payload: options.body as object }),
  });
type Response = Awaited<ReturnType<typeof send>>;
const failure = (response: Response) => [
  response.statusCode,
  response.json<ErrorResponse>().error.code,
];
const issues = (response: Response) =>
  response.json<{ error: { details?: ValidationIssue[] } }>().error.details ?? [];
const withId = (path: string, id: string) => path.replace(/\{\w+\}/, id);
/** Staff routes answer to staff only, and the other way round nothing changes for users. */
const actorFor = (path: string) => (path.startsWith('/v1/admin') ? admin : owner);

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_contract' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  place = await findPlace(prisma);
  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/5';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  app = await createTestApp(
    loadTestConfig({
      DATABASE_URL: db.url,
      REDIS_URL: redisUrl.toString(),
      TRUST_PROXY: '127.0.0.1',
    }),
  );
  [owner, stranger, admin] = [await signUp(app), await signUp(app), await signUp(app)];
  admin.token = (await makeStaff(app, prisma, admin, 'admin')).token;
}, 60_000);

afterAll(async () => {
  await app.close();
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

beforeEach(async () => {
  await redis.flushdb();
});

describe('sign-in', () => {
  const isPrivate = named(
    ({ name, operation }) => (operation.security?.length ?? 0) > 0 && !PUBLIC_WITH_TOKEN.has(name),
  );
  it('is needed everywhere except here', () => {
    const names = new Set(isPrivate.map(([name]) => name));
    expect(OPERATIONS.map(({ name }) => name).filter((name) => !names.has(name))).toEqual([
      'GET /health/live',
      'GET /health/ready',
      'POST /v1/auth/otp/request',
      'POST /v1/auth/otp/verify',
      'POST /v1/auth/email/magic-link',
      'POST /v1/auth/email/verify',
      'POST /v1/auth/refresh',
      'GET /v1/categories',
      'GET /v1/locations',
      'GET /v1/listings',
      'GET /v1/listings/{id}',
      'POST /v1/listings/{id}/view',
      'GET /v1/users/{id}',
      'GET /v1/users/{id}/listings',
      'GET /v1/sitemap',
      'GET /v1/sitemap/listings',
    ]);
  });

  it.each(isPrivate)('%s', async (_name, { method, path }) => {
    const url = withId(path, randomUUID());
    const body = method === 'POST' || method === 'PATCH' ? {} : undefined;
    expect(failure(await send(null, method, url, { body }))).toEqual([401, 'UNAUTHENTICATED']);
    const forged = { ...owner, token: `${owner.token.slice(0, -4)}AAAA` };
    expect(failure(await send(forged, method, url, { body }))).toEqual([401, 'UNAUTHENTICATED']);
  });
});

describe('input checks', () => {
  it.each(named(({ path }) => path.includes('{')))(
    '%s refuses a malformed ID',
    async (_name, { method, path }) => {
      for (const id of ['1', "'%20OR%201=1--", '..%2f..%2fadmin', randomUUID().slice(1)]) {
        const response = await send(actorFor(path), method, withId(path, id), {
          ...(method === 'POST' || method === 'PATCH' ? { body: {} } : {}),
        });
        expect(failure(response), id).toEqual([400, 'VALIDATION_FAILED']);
      }
    },
  );

  const withBody = named(({ operation }) => operation.requestBody !== undefined);
  it.each(withBody)('%s refuses unknown fields', async (name, { method, path }) => {
    // Unions tell the unknown field only once they know the variant.
    const variant = name === 'POST /v1/appeals' ? { targetType: 'user' } : {};
    const response = await send(actorFor(path), method, withId(path, randomUUID()), {
      body: { ...variant, role: 'admin', sellerId: stranger.id },
    });
    expect(failure(response)).toEqual([400, 'VALIDATION_FAILED']);
    if (name === 'POST /v1/me/notifications/read') return;
    expect(issues(response).map((issue) => issue.code)).toContain('unrecognized_keys');
  });

  it.each(withBody)('%s refuses what the database cannot store', async (_name, target) => {
    let deep: unknown = 1;
    for (let i = 0; i < 5_000; i++) deep = [deep];
    for (const body of [{ a: ['x\0'] }, { 'a\0': 1 }, { a: '\ud800' }, { a: deep }]) {
      const response = await send(owner, target.method, withId(target.path, randomUUID()), {
        body,
      });
      expect(failure(response)).toEqual([400, 'VALIDATION_FAILED']);
      expect(issues(response)).toMatchObject([{ code: 'unsafe_input' }]);
    }
  });

  it('checks addresses too', async () => {
    expect(failure(await send(null, 'GET', '/v1/listings?q=%00'))).toEqual([
      400,
      'VALIDATION_FAILED',
    ]);
  });
});

describe('answers that no feature test asks for', () => {
  it.each([
    '/v1/me/reports?cursor=1',
    '/v1/me/notifications?limit=0',
    '/v1/admin/reports?status=lost',
    '/v1/admin/reports/groups?reason=lost',
    '/v1/admin/metrics/sla?days=32',
    '/v1/admin/metrics/dashboard?days=32',
    '/v1/admin/audit-log?action=lost',
    '/v1/admin/banned-terms?locale=fr',
  ])('GET %s: 400', async (path) => {
    expect(failure(await send(actorFor(path), 'GET', path))).toEqual([400, 'VALIDATION_FAILED']);
  });

  const [note, reasonCode] = ['Checked by phone.', 'scam_suspected'];
  const names = { so: 'X', en: 'X', ar: 'X' };
  it.each<[Method, string, object]>([
    ['POST', 'cases/{id}/release', {}],
    ['POST', 'cases/{id}/close', { note }],
    ['POST', 'appeals/{id}/decision', { decision: 'accept', note }],
    ['POST', 'users/{id}/limit', { reasonCode, days: 3 }],
    ['POST', 'users/{id}/suspend', { reasonCode, days: 3 }],
    ['POST', 'users/{id}/ban', { reasonCode, note }],
    ['POST', 'users/{id}/unban', { note }],
    ['POST', 'users/{id}/badges', { badge: 'pro_business', granted: true }],
    ['PATCH', 'banned-terms/{id}', { action: 'review' }],
    ['PATCH', 'categories/{id}', { icon: 'car' }],
    ['DELETE', 'categories/{id}', {}],
    ['POST', 'categories/{id}/attributes', { key: 'x', type: 'text', labels: { so: 'X' } }],
    ['POST', 'categories/{id}/attributes/order', { ids: [randomUUID()] }],
    ['PATCH', 'attributes/{id}', { required: true }],
    ['DELETE', 'attributes/{id}', {}],
    ['PATCH', 'regions/{id}', { names }],
    ['DELETE', 'regions/{id}', {}],
    ['PATCH', 'cities/{id}', { names }],
    ['DELETE', 'cities/{id}', {}],
    ['PATCH', 'districts/{id}', { names }],
    ['DELETE', 'districts/{id}', {}],
  ])('%s /v1/admin/%s: 404 for an unknown ID', async (method, path, body) => {
    const url = withId(`/v1/admin/${path}`, randomUUID());
    expect(failure(await send(admin, method, url, { body }))).toEqual([404, 'NOT_FOUND']);
  });

  it.each(['renew', 'bump'])('a limited seller cannot %s', async (action) => {
    const seller = await signUp(app);
    const id = await addListing(prisma, seller.id, place, 'active');
    // Close to its end and online for a while: only the account is in the way.
    await prisma.listing.update({
      where: { id },
      data: {
        publishedAt: new Date(Date.now() - 29 * 86_400_000),
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await prisma.user.update({ where: { id: seller.id }, data: { status: 'limited' } });
    const url = `/v1/listings/${id}/${action}`;
    expect(failure(await send(seller, 'POST', url))).toEqual([403, 'POSTING_RESTRICTED']);
    await prisma.user.update({ where: { id: seller.id }, data: { status: 'active' } });
    expect((await send(seller, 'POST', url)).statusCode).toBe(200);
  });
});

describe('ownership', () => {
  /** What each route with an ID does with a thing of somebody else. */
  const ACCESS: Record<string, 'owner' | 'self' | 'public' | 'staff'> = {
    'DELETE /v1/me/sessions/{id}': 'owner',
    'POST /v1/media/{id}/complete': 'owner',
    'GET /v1/media/{id}': 'owner',
    'GET /v1/listings/{id}': 'public',
    'POST /v1/listings/{id}/view': 'public',
    'GET /v1/users/{id}': 'public',
    'GET /v1/users/{id}/listings': 'public',
    'PATCH /v1/listings/{id}': 'owner',
    'DELETE /v1/listings/{id}': 'owner',
    'POST /v1/listings/{id}/publish': 'owner',
    'POST /v1/listings/{id}/mark-sold': 'owner',
    'POST /v1/listings/{id}/renew': 'owner',
    'POST /v1/listings/{id}/bump': 'owner',
    'DELETE /v1/saved-searches/{id}': 'owner',
    // These act for the signed-in user, on something everybody may see.
    'POST /v1/favorites/{listingId}': 'self',
    'DELETE /v1/favorites/{listingId}': 'self',
    'POST /v1/listings/{id}/contact': 'self',
    'POST /v1/blocks/{userId}': 'self',
    'DELETE /v1/blocks/{userId}': 'self',
  };

  it('is decided for every route with an ID', () => {
    const routes = OPERATIONS.filter(({ path }) => path.includes('{'));
    // Roles of the staff routes: moderation.e2e.test.ts.
    const users = routes.filter(({ path }) => !path.startsWith('/v1/admin'));
    expect(users.map(({ name }) => name).sort()).toEqual(Object.keys(ACCESS).sort());
  });

  /** Something of the owner that the route could change, and how to read it back. */
  const create = async (path: string): Promise<{ id: string; read: () => Promise<unknown> }> => {
    if (path.startsWith('/v1/me/sessions')) {
      const { familyId: id } = await prisma.session.findFirstOrThrow({
        where: { userId: owner.id, revokedAt: null },
      });
      return { id, read: () => prisma.session.findMany({ where: { familyId: id } }) };
    }
    if (path.startsWith('/v1/media')) {
      const { id } = await prisma.media.create({
        data: { ownerId: owner.id, kind: 'listing', storageKeyOriginal: `t/${randomUUID()}` },
      });
      return { id, read: () => prisma.media.findUnique({ where: { id } }) };
    }
    if (path.startsWith('/v1/saved-searches')) {
      const { id } = await prisma.savedSearch.create({
        data: { userId: owner.id, query: { q: 'table' } },
      });
      return { id, read: () => prisma.savedSearch.findUnique({ where: { id } }) };
    }
    const status = /renew|sold|bump/.test(path) ? 'active' : 'draft';
    const id = await addListing(prisma, owner.id, place, status);
    return { id, read: () => prisma.listing.findUnique({ where: { id } }) };
  };

  it.each(named(({ name }) => ACCESS[name] === 'owner'))(
    '%s: "not found" for others, unchanged',
    async (_name, { method, path, operation }) => {
      const { id, read } = await create(path);
      const before = await read();
      const body = operation.requestBody === undefined ? {} : { body: { priceMinor: 1 } };
      const url = withId(path, id);
      const other = await send(stranger, method, url, body);
      expect(failure(other)).toEqual([404, 'NOT_FOUND']);
      // The same answer as for something that does not exist.
      const nothing = await send(stranger, method, withId(path, randomUUID()), body);
      expect(nothing.json<ErrorResponse>().error.message).toBe(
        other.json<ErrorResponse>().error.message,
      );
      expect(await read()).toEqual(before);
      if (path.startsWith('/v1/me/sessions')) return; // Would sign the owner out.
      expect((await send(owner, method, url, body)).statusCode).not.toBe(404);
    },
  );

  it('hides drafts and other people’s decisions', async () => {
    const draft = await addListing(prisma, owner.id, place, 'draft');
    const rejected = await addListing(prisma, owner.id, place, 'rejected');
    const attempts = [
      send(stranger, 'GET', `/v1/listings/${draft}`),
      send(null, 'GET', `/v1/listings/${draft}`),
      send(stranger, 'POST', `/v1/favorites/${draft}`),
      send(stranger, 'POST', `/v1/listings/${draft}/contact`, { body: { channel: 'call' } }),
      send(stranger, 'POST', '/v1/reports', {
        body: { targetType: 'listing', targetId: draft, reason: 'scam' },
      }),
      send(stranger, 'POST', '/v1/appeals', {
        body: { targetType: 'listing', targetId: rejected, message: 'This was a mistake, look.' },
      }),
    ];
    for (const attempt of attempts) expect(failure(await attempt)).toEqual([404, 'NOT_FOUND']);
  });
});

describe('rate limits', () => {
  /** Counted only once everything else is right: tested with the feature. */
  const COUNTED_LATER = new Set([
    'POST /v1/media/upload-url',
    'POST /v1/listings/{id}/publish',
    'POST /v1/listings/{id}/contact',
  ]);
  it.each(named(({ name, operation }) => '429' in operation.responses && !COUNTED_LATER.has(name)))(
    '%s',
    async (_name, { method, path }) => {
      const actor = actorFor(path);
      const attempt = () =>
        send(actor, method, withId(path, randomUUID()), method === 'GET' ? {} : { body: {} });
      let response = await attempt();
      for (let i = 0; i < 130 && response.statusCode !== 429; i++) response = await attempt();
      expect(failure(response)).toEqual([429, 'RATE_LIMITED']);
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      expect(response.headers['ratelimit-remaining']).toBe('0');
    },
  );

  it('has a ceiling for everything else, per account', async () => {
    const write = (actor: Actor) => send(actor, 'DELETE', `/v1/favorites/${randomUUID()}`);
    for (let i = 0; i < GENERAL_LIMITS.write.limit; i++) {
      expect((await write(owner)).statusCode).toBe(204);
    }
    expect(failure(await write(owner))).toEqual([429, 'RATE_LIMITED']);
    expect((await write(stranger)).statusCode).toBe(204);
    // Reading is counted apart, and does not show the ceiling.
    const read = await send(owner, 'GET', '/v1/me');
    expect(read.statusCode).toBe(200);
    expect(read.headers['ratelimit-limit']).toBeUndefined();
  });

  it('counts visitors by the address the proxy saw, not the one they claim', async () => {
    const headers = { 'x-forwarded-for': '203.0.113.99, 198.51.100.7' };
    await send(null, 'GET', '/v1/listings', { headers });
    const keys = await redis.keys('rl:api-anonymous:*');
    expect(keys).toEqual([expect.stringContaining('rl:api-anonymous:ip:198.51.100.7:')]);
  });
});

describe('Idempotency-Key', () => {
  const upload = (sha256 = 'a'.repeat(64)) => ({
    kind: 'listing',
    contentType: 'image/webp',
    bytes: 1000,
    sha256,
  });
  const report = (targetId: string, over: object = {}) => ({
    targetType: 'listing',
    targetId,
    reason: 'scam',
    ...over,
  });
  const post = (actor: Actor, path: string, body: object, key: string) =>
    send(actor, 'POST', path, { body, headers: { 'idempotency-key': key } });
  const listing = () => addListing(prisma, owner.id, place, 'active');

  it('repeats the first response for a day', async () => {
    const [key, target] = [randomUUID(), await listing()];
    const first = await post(stranger, '/v1/reports', report(target), key);
    expect(first.statusCode, first.body).toBe(201);
    expect(first.headers['idempotency-replayed']).toBeUndefined();
    await prisma.report.updateMany({ where: { targetId: target }, data: { status: 'dismissed' } });

    const again = await post(stranger, '/v1/reports', report(target), key);
    expect(again.statusCode).toBe(201);
    expect(again.headers['idempotency-replayed']).toBe('true');
    expect(again.json()).toEqual(first.json());
    expect(await prisma.report.count({ where: { targetId: target } })).toBe(1);
    const ttl = await redis.ttl(`idem:${stranger.id}:report.create:${key}`);
    expect(ttl).toBeGreaterThan(86_300);
    expect(ttl).toBeLessThanOrEqual(86_400);

    // Without the key, or with a new one, it is a new report.
    expect((await post(stranger, '/v1/reports', report(target), randomUUID())).json()).not.toEqual(
      first.json(),
    );
  });

  it('returns the draft as it was created, for listings', async () => {
    const key = randomUUID();
    const body = {
      ...place,
      title: 'Table with four chairs',
      description: 'Solid wood, a few scratches.',
      priceMinor: 5_000,
      condition: 'good',
    };
    const first = ListingSchema.parse((await post(owner, '/v1/listings', body, key)).json());
    await send(owner, 'PATCH', `/v1/listings/${first.id}`, { body: { priceMinor: 6_000 } });
    expect((await post(owner, '/v1/listings', body, key)).json()).toEqual(first);
    // Also when Redis has forgotten it: the database remembers which draft it was.
    await redis.flushdb();
    expect((await post(owner, '/v1/listings', body, key)).json()).toMatchObject({
      id: first.id,
      priceMinor: 6_000,
    });
  });

  it('refuses the key for something else, but not for another user or action', async () => {
    const [key, target] = [randomUUID(), await listing()];
    expect((await post(stranger, '/v1/reports', report(target), key)).statusCode).toBe(201);
    const other = await post(stranger, '/v1/reports', report(target, { reason: 'sold' }), key);
    expect(failure(other)).toEqual([409, 'IDEMPOTENCY_KEY_REUSED']);
    expect((await post(admin, '/v1/reports', report(target), key)).statusCode).toBe(201);
    expect((await post(stranger, '/v1/media/upload-url', upload(), key)).statusCode).toBe(200);
  });

  it('does it once when the same request arrives several times at once', async () => {
    const [key, target] = [randomUUID(), await listing()];
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => post(stranger, '/v1/reports', report(target), key)),
    );
    expect(responses.map((r) => r.statusCode)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(responses.map((r) => r.body)).size).toBe(1);
    expect(responses.filter((r) => r.headers['idempotency-replayed'] === 'true')).toHaveLength(4);
  });

  it('does not remember failures', async () => {
    const [key, target] = [randomUUID(), await addListing(prisma, owner.id, place, 'draft')];
    expect((await post(stranger, '/v1/reports', report(target), key)).statusCode).toBe(404);
    await prisma.listing.update({
      where: { id: target },
      data: { status: 'active', publishedAt: new Date() },
    });
    expect((await post(stranger, '/v1/reports', report(target), key)).statusCode).toBe(201);
  });

  it('answers a retry although the daily limit is used up', async () => {
    const [key, target] = [randomUUID(), await listing()];
    const first = await post(stranger, '/v1/reports', report(target), key);
    let last = first;
    for (let i = 0; i < 25 && last.statusCode !== 429; i++) {
      last = await post(stranger, '/v1/reports', report(target), randomUUID());
    }
    expect(last.statusCode).toBe(429);
    expect((await post(stranger, '/v1/reports', report(target), key)).json()).toEqual(first.json());
  });

  it('gives a new upload address once the first one is about to end', async () => {
    const [key, body] = [randomUUID(), upload('b'.repeat(64))];
    const ask = async () =>
      UploadUrlResponseSchema.parse((await post(owner, '/v1/media/upload-url', body, key)).json());
    const first = await ask();
    expect(await ask()).toEqual(first);
    const storeKey = `idem:${owner.id}:media.upload:${key}`;
    expect(await redis.ttl(storeKey)).toBeLessThanOrEqual(540);
    await redis.del(storeKey);
    const later = await ask();
    expect(later.mediaId).toBe(first.mediaId);
    expect(later.uploadUrl).not.toBeNull();
  });

  it('is optional except for listings, and always checked', async () => {
    const body = report(await listing());
    const bare = await app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: { authorization: `Bearer ${stranger.token}` },
      payload: body,
    });
    expect(bare.statusCode).toBe(201);
    expect(failure(await post(stranger, '/v1/reports', body, 'short'))).toEqual([
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
    ]);
  });
});
