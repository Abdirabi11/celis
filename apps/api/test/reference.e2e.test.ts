// GET /v1/categories and /v1/locations against the real seed data, real Postgres
// (a throwaway database) and Redis (database index 12, flushed).
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  CategoriesResponseSchema,
  LocationsResponseSchema,
  validateAttributes,
} from '@celis/contracts';
import type { Category } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData, walkCategories } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { REDIS } from '../src/infra/redis/redis.module.js';
import { CategoriesService } from '../src/modules/categories/index.js';
import { LocationsService } from '../src/modules/locations/index.js';

import { ALLOWED_ORIGIN, API_ROOT, createTestApp, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { SeedData } from '../src/db/seed/data.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const MAX_GZIP_BYTES = 30 * 1024;
const PATHS = ['/v1/categories', '/v1/locations'] as const;

let app: NestFastifyApplication;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let seed: SeedData;

const get = (url: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url, headers });

async function categories(locale = 'en') {
  const response = await get(`/v1/categories?locale=${locale}`);
  expect(response.statusCode, response.body).toBe(200);
  return CategoriesResponseSchema.parse(response.json());
}

function* flatten(nodes: readonly Category[]): Generator<Category> {
  for (const node of nodes) {
    yield node;
    yield* flatten(node.children);
  }
}

async function categoryBySlug(slug: string, locale = 'en'): Promise<Category> {
  const found = [...flatten((await categories(locale)).categories)].find((c) => c.slug === slug);
  if (!found) throw new Error(`no category ${slug}`);
  return found;
}

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_reference' });
  prisma = createPrismaClient(db.url);
  seed = loadSeedData(join(API_ROOT, 'prisma', 'seed-data'));
  await runSeed(prisma, seed, {});
  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/12';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  app = await createTestApp(
    loadTestConfig({ DATABASE_URL: db.url, REDIS_URL: redisUrl.toString() }),
  );
}, 120_000);

afterEach(() => redis.flushdb());

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
  await redis.flushdb();
  redis.disconnect();
  await db.drop();
});

describe.each(PATHS)('%s: HTTP caching', (path) => {
  it('is public and cacheable, with an ETag that is stable across rebuilds', async () => {
    const first = await get(`${path}?locale=so`);
    expect(first.statusCode).toBe(200);
    expect(first.headers['cache-control']).toBe(
      'public, max-age=3600, stale-while-revalidate=86400',
    );
    expect(first.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(first.headers.etag).toMatch(/^W\/"[\w-]{27}"$/);
    await redis.flushdb();
    expect((await get(`${path}?locale=so`)).headers.etag).toBe(first.headers.etag);
    expect((await get(`${path}?locale=en`)).headers.etag).not.toBe(first.headers.etag);
  });

  it('answers 304 without a body when the ETag matches, and 200 when it does not', async () => {
    const etag = String((await get(path)).headers.etag);
    const same = await get(path, { 'if-none-match': `"other", ${etag}` });
    expect(same.statusCode).toBe(304);
    expect(same.body).toBe('');
    expect(same.headers.etag).toBe(etag);
    expect(same.headers['cache-control']).toContain('max-age=3600');
    expect((await get(path, { 'if-none-match': '"other"' })).statusCode).toBe(200);
  });

  it('compresses as the client asks, always with the same content', async () => {
    const plain = await get(path);
    expect(plain.headers['content-encoding']).toBeUndefined();
    const gzip = await get(path, { 'accept-encoding': 'gzip' });
    expect(gzip.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(gzip.rawPayload).toString()).toBe(plain.body);
    const br = await get(path, { 'accept-encoding': 'gzip, br', origin: ALLOWED_ORIGIN });
    expect(br.headers['content-encoding']).toBe('br');
    expect(brotliDecompressSync(br.rawPayload).toString()).toBe(plain.body);
    expect(String(br.headers.vary)).toMatch(/Origin.*Accept-Encoding/);
  });

  it.each(['so', 'en', 'ar'])('stays under 30 KB gzipped in %s', async (locale) => {
    const response = await get(`${path}?locale=${locale}`, { 'accept-encoding': 'gzip' });
    expect(response.rawPayload.length).toBeLessThan(MAX_GZIP_BYTES);
  });

  it.each(['', '?locale=fr', '?locale=', '?locale=en&locale=ar'])(
    'uses Somali for "%s"',
    async (query) => {
      const response = await get(`${path}${query}`);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ locale: 'so' });
    },
  );

  it('serves repeat requests from Redis', async () => {
    await get(path);
    const [key, ...others] = await redis.keys('ref:*');
    expect(others).toEqual([]);
    expect(await redis.ttl(key ?? '')).toBeGreaterThan(0);
    await redis.hset(key ?? '', 'json', '"from redis"');
    expect((await get(path)).json()).toBe('from redis');
  });

  it('still answers when Redis is down', async () => {
    const client = app.get<Redis>(REDIS);
    const spy = vi.spyOn(client, 'get').mockRejectedValue(new Error('down'));
    expect((await get(path)).statusCode).toBe(200);
    expect(spy).toHaveBeenCalled();
  });
});

describe('GET /v1/categories', () => {
  it('returns the whole seeded tree, in order, in each language', async () => {
    for (const locale of ['so', 'en', 'ar'] as const) {
      const body = await categories(locale);
      expect(body.locale).toBe(locale);
      expect([...flatten(body.categories)].map((c) => [c.slug, c.name, c.icon])).toEqual(
        [...walkCategories(seed.categories.categories)].map(({ node }) => [
          node.slug,
          node.name[locale],
          node.icon ?? null,
        ]),
      );
    }
  });

  it('describes attributes well enough to validate a listing with the shared validator', async () => {
    const phones = await categoryBySlug('smartphones');
    expect(phones.attributes.map((a) => a.key)).toEqual([
      'brand',
      'model',
      'storage_gb',
      'ram_gb',
      'battery_health',
      'dual_sim',
    ]);
    expect(phones.attributes.find((a) => a.key === 'battery_health')).toMatchObject({
      type: 'int',
      unit: '%',
      required: false,
      label: 'Battery health',
      validation: { min: 0, max: 100 },
    });
    const brand = phones.attributes[0];
    if (brand?.type !== 'enum') throw new Error('brand should be an enum');
    const good = {
      brand: brand.options[0]?.value,
      model: 'A15',
      storage_gb: '128',
      battery_health: 90,
    };
    expect(validateAttributes(phones.attributes, good)).toMatchObject({ ok: true });
    expect(
      validateAttributes(phones.attributes, { ...good, battery_health: 101, colour: 'red' }),
    ).toMatchObject({
      ok: false,
      issues: [
        { path: 'battery_health', code: 'too_big', limit: 100 },
        { path: 'colour', code: 'unknown_attribute' },
      ],
    });
  });

  it('does not reveal the review rules', async () => {
    expect((await get('/v1/categories')).body).not.toMatch(/review/i);
  });

  it('falls back to Somali where a translation is missing', async () => {
    const books = await prisma.category.findUniqueOrThrow({
      where: { slug: 'books' },
      include: { translations: true, attributes: { where: { key: 'title' } } },
    });
    const attributeId = books.attributes[0]?.id ?? '';
    const label = await prisma.attributeTranslation.findMany({ where: { entityId: attributeId } });
    await prisma.categoryTranslation.deleteMany({ where: { categoryId: books.id, locale: 'ar' } });
    await prisma.attributeTranslation.deleteMany({
      where: { entityId: attributeId, locale: 'ar' },
    });
    try {
      const book = await categoryBySlug('books', 'ar');
      expect(book.name).toBe('Buugaag');
      expect(book.attributes[0]?.label).toBe('Magaca Buugga');
    } finally {
      await prisma.categoryTranslation.createMany({
        data: books.translations,
        skipDuplicates: true,
      });
      await prisma.attributeTranslation.createMany({ data: label, skipDuplicates: true });
    }
  });

  it('shows a change once the hook has run, and hides an inactive branch', async () => {
    const before = await get('/v1/categories');
    await prisma.category.update({ where: { slug: 'electronics' }, data: { isActive: false } });
    try {
      expect((await get('/v1/categories')).headers.etag).toBe(before.headers.etag);
      await app.get(CategoriesService).onChanged();
      const after = await get('/v1/categories', { 'if-none-match': String(before.headers.etag) });
      expect(after.statusCode).toBe(200);
      const slugs = [...flatten(CategoriesResponseSchema.parse(after.json()).categories)].map(
        (c) => c.slug,
      );
      expect(slugs).toContain('books');
      expect(slugs).not.toContain('electronics');
      expect(slugs).not.toContain('tvs');
    } finally {
      await prisma.category.update({ where: { slug: 'electronics' }, data: { isActive: true } });
    }
  });
});

describe('GET /v1/locations', () => {
  it('returns every seeded place, with Mogadishu first and the only launch city', async () => {
    const response = await get('/v1/locations?locale=en');
    const { regions } = LocationsResponseSchema.parse(response.json());
    const cities = regions.flatMap((region) => region.cities);
    const seeded = seed.locations.regions.flatMap((region) => region.cities);
    expect(cities.map((city) => city.slug).sort()).toEqual(seeded.map((city) => city.slug).sort());
    expect(cities.filter((city) => city.isLaunchCity).map((city) => city.slug)).toEqual([
      'mogadishu',
    ]);
    expect(cities[0]?.slug).toBe('mogadishu');
    expect(cities[0]?.center).not.toBeNull();
    expect(cities.flatMap((city) => city.districts)).toHaveLength(
      seeded.reduce((n, city) => n + city.districts.length, 0),
    );
    const names = cities[0]?.districts.map((district) => district.name) ?? [];
    expect(names).toEqual([...names].sort(new Intl.Collator('en').compare));
  });

  it('uses the Somali name where the translation is blank, after the hook has run', async () => {
    const city = await prisma.city.findUniqueOrThrow({ where: { slug: 'garowe' } });
    await get('/v1/locations?locale=ar');
    await prisma.city.update({ where: { id: city.id }, data: { nameAr: ' ' } });
    try {
      await app.get(LocationsService).onChanged();
      const body = LocationsResponseSchema.parse((await get('/v1/locations?locale=ar')).json());
      const garowe = body.regions.flatMap((r) => r.cities).find((c) => c.slug === 'garowe');
      expect(garowe?.name).toBe(city.nameSo);
    } finally {
      await prisma.city.update({ where: { id: city.id }, data: { nameAr: city.nameAr } });
    }
  });
});
