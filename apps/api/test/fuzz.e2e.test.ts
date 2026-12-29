// Property-based tests of the running API: whatever arrives, it answers with a
// sensible status. Throwaway Postgres database, Redis database index 4 (flushed)
// and a real worker, which creates the search index.
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import * as fc from 'fast-check';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  containsContactInfo,
  LISTING_CONDITIONS,
  LISTING_RULES,
  ListingSchema,
  SearchListingsResponseSchema,
  textLength,
} from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { WorkerModule } from '../src/worker.module.js';

import { findPlace, signUp } from './support/actors.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { Actor, Place } from './support/actors.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

let app: NestFastifyApplication;
let degraded: NestFastifyApplication;
let worker: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let place: Place;
let user: Actor;

const clearLimits = async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
};

const RUNS = { numRuns: 200, plugins: [fc.beforeEach(clearLimits)] };

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_fuzz' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  place = await findPlace(prisma);
  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/4';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  const env = { DATABASE_URL: db.url, REDIS_URL: redisUrl.toString() };
  config = loadTestConfig(env);
  app = await createTestApp(config);
  degraded = await createTestApp(loadTestConfig({ ...env, MEILI_HOST: 'http://127.0.0.1:1' }));
  worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
  // The worker creates the index.
  await vi.waitFor(
    async () => {
      const response = await app.inject({ url: '/v1/listings' });
      expect(SearchListingsResponseSchema.parse(response.json()).degraded).toBe(false);
    },
    { timeout: 30_000, interval: 500 },
  );
  user = await signUp(app);
}, 90_000);

afterAll(async () => {
  await worker.close();
  await dropSearchIndex(config);
  await app.close();
  await degraded.close();
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

beforeEach(clearLimits);

/** Any text, with what tends to break parsers more often than chance would have it. */
const text = fc.oneof(
  fc.string({ unit: 'binary', maxLength: 40 }),
  fc.string({ unit: 'grapheme', maxLength: 40 }),
  fc.constantFrom(
    '',
    '"',
    "'",
    '\\',
    '%',
    '_',
    '" OR 1=1',
    "'; DROP TABLE listings;--",
    '__proto__',
    'constructor',
    'NaN',
    '-0',
    '1e999',
    '99999999999999999999',
    'null',
    'سيارة',
    '𝕏',
    // Valid in JSON, but Postgres cannot store them.
    '\0',
    'miis\0',
    '\ud800',
  ),
);

describe('GET /v1/listings', () => {
  const PARAMETERS = [
    'q',
    'category',
    'city',
    'district',
    'price_min',
    'price_max',
    'condition',
    'sort',
    'cursor',
    'limit',
    'facets',
    'locale',
    'attrs[brand]',
    'attrs[__proto__]',
    'attrs',
  ];
  /** Often valid, so that requests get past the checks and reach the search. */
  const VALID: Record<string, fc.Arbitrary<string>> = {
    category: fc.constantFrom('phones', 'furniture', 'electronics'),
    city: fc.constantFrom('mogadishu', 'hargeisa'),
    price_min: fc.nat(1000).map(String),
    price_max: fc.integer({ min: 1000, max: 10_000_000 }).map(String),
    condition: fc.constantFrom(...LISTING_CONDITIONS),
    sort: fc.constantFrom('newest', 'price_asc', 'price_desc', 'relevance'),
    limit: fc.integer({ min: 1, max: 50 }).map(String),
    facets: fc.constantFrom('0', '1'),
    locale: fc.constantFrom('so', 'en', 'ar'),
  };
  const query = fc
    .uniqueArray(
      fc.constantFrom(...PARAMETERS).chain((name) => {
        const valid = VALID[name];
        const value = valid ? fc.oneof({ weight: 6, arbitrary: valid }, text) : text;
        return fc.tuple(fc.constant(name), value);
      }),
      { maxLength: 5, selector: ([name]) => name },
    )
    .map((pairs) => pairs.map((pair) => pair.map(encode).join('=')).join('&'));
  const encode = (value: string) => encodeURIComponent(value.replace(/\p{Surrogate}/gu, ''));

  it.each([
    ['Meilisearch', () => app],
    ['Postgres', () => degraded],
  ])('answers 200 or 400 for any parameters (%s)', async (_name, target) => {
    let found = 0;
    await fc.assert(
      fc.property(query, async (search) => {
        const response = await target().inject({ url: `/v1/listings?${search}` });
        expect([200, 400], response.body).toContain(response.statusCode);
        if (response.statusCode !== 200) return;
        found++;
        const page = SearchListingsResponseSchema.parse(response.json());
        // A search that Meilisearch refuses would fall back to Postgres.
        expect(page.degraded).toBe(target() === degraded);
      }),
      RUNS,
    );
    expect(found).toBeGreaterThan(RUNS.numRuns / 5);
  });

  it('survives broken percent signs', async () => {
    await fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom('%', 'f', '0', '&', '=', '[') }),
        async (raw) => {
          const { statusCode } = await app.inject({ url: `/v1/listings?q=${raw}` });
          expect([200, 400]).toContain(statusCode);
        },
      ),
      RUNS,
    );
  });
});

describe('POST /v1/listings', () => {
  const valid = () => ({
    ...place,
    title: 'Wooden table with chairs',
    description: 'Solid wood, a few scratches on one side.',
    priceMinor: 4_000,
    condition: 'good',
    landmarkText: 'near the market',
    isNegotiable: true,
    contactPrefs: { call: true, whatsapp: false },
  });
  const create = (payload: unknown) =>
    app.inject({
      method: 'POST',
      url: '/v1/listings',
      headers: {
        authorization: `Bearer ${user.token}`,
        'idempotency-key': randomUUID(),
        'content-type': 'application/json',
      },
      payload: JSON.stringify(payload),
    });

  it('answers 400 for any JSON that is not a listing', async () => {
    await fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 4 }), async (body) => {
        expect((await create(body)).statusCode).toBe(400);
      }),
      RUNS,
    );
  });

  it('takes a listing with any one field replaced, or explains why not', async () => {
    const fields = [...Object.keys(valid()), 'attributes', 'mediaIds', 'isFree', 'currency'];
    const value = fc.oneof(
      text,
      fc.jsonValue({ maxDepth: 3 }),
      fc.integer(),
      fc.double(),
      fc.dictionary(text, fc.jsonValue({ maxDepth: 1 }), { maxKeys: 3 }),
      fc.uuid(),
    );
    await fc.assert(
      fc.property(fc.constantFrom(...fields), value, async (field, replacement) => {
        const response = await create({ ...valid(), [field]: replacement });
        expect([201, 400], response.body).toContain(response.statusCode);
        if (response.statusCode === 201) ListingSchema.parse(response.json());
      }),
      { ...RUNS, numRuns: 400 },
    );
  });

  it('stores texts within the rules, whatever people write', async () => {
    const words = fc.array(
      fc.oneof(text, fc.constantFrom('table', 'miis', 'طاولة', '0612345678', 'a@b.so', '\u202e')),
      { minLength: 3, maxLength: 12 },
    );
    let stored = 0;
    await fc.assert(
      fc.property(words, words, async (title, description) => {
        const response = await create({
          ...valid(),
          title: `table ${title.join(' ')}`,
          description: `Solid wood table. ${description.join(' ')}`,
        });
        expect([201, 400], response.body).toContain(response.statusCode);
        if (response.statusCode !== 201) return;
        stored++;
        const listing = ListingSchema.parse(response.json());
        expect(textLength(listing.title)).toBeLessThanOrEqual(LISTING_RULES.titleMax);
        expect(textLength(listing.title)).toBeGreaterThanOrEqual(LISTING_RULES.titleMin);
        expect(containsContactInfo(listing.title)).toBe(false);
        expect(containsContactInfo(listing.description)).toBe(false);
        expect(listing.title).not.toMatch(/[\u202a-\u202e\u200b]/);
      }),
      RUNS,
    );
    expect(stored).toBeGreaterThan(5);
  });
});

describe('POST /v1/saved-searches', () => {
  it('stores any search it accepts', async () => {
    const query = fc.record(
      { q: text, category: fc.oneof(text, fc.constant('furniture')), price_min: fc.integer() },
      { requiredKeys: [] },
    );
    let stored = 0;
    await fc.assert(
      fc.property(query, async (search) => {
        const response = await app.inject({
          method: 'POST',
          url: '/v1/saved-searches',
          headers: { authorization: `Bearer ${user.token}` },
          payload: { query: search },
        });
        expect([201, 400], response.body).toContain(response.statusCode);
        if (response.statusCode === 201) stored++;
        // Below the most that one person can have.
        await prisma.savedSearch.deleteMany();
      }),
      RUNS,
    );
    expect(stored).toBeGreaterThan(10);
  });
});
