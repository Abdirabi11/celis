// Search end to end against the real Meilisearch (an index of its own), a throwaway
// Postgres database and Redis database index 7 (flushed). The API reaches Meilisearch
// through a small proxy that the tests can switch off.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { Meilisearch } from 'meilisearch';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  LEGAL_VERSIONS,
  OtpVerifyResponseSchema,
  SearchListingsResponseSchema,
  SITEMAP_PAGE_SIZE,
  SitemapListingsResponseSchema,
  SitemapResponseSchema,
  VARIANT_NAMES,
} from '@celis/contracts';
import type { ErrorResponse, Listing, SearchListingsResponse } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { ListingEventsService } from '../src/modules/listings/index.js';
import { ListingIndexer, OutboxDrainer, SearchIndexerModule } from '../src/modules/search/index.js';
import { WorkerModule } from '../src/worker.module.js';

import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { AddressInfo, Server, Socket } from 'node:net';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const METRICS_TOKEN = 'metrics-token-for-tests-only';
const START = Date.now();
const hoursAgo = (hours: number) => new Date(START - hours * HOUR);

let app: NestFastifyApplication;
let indexing: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let meili: Meilisearch;
let indexer: ListingIndexer;
let drainer: OutboxDrainer;
let proxy: MeiliProxy;
let sellerId: string;
let events: ListingEventsService;
const categories = new Map<string, string>();
const cities = new Map<string, { id: string; districts: string[] }>();

/** Passes bytes on to Meilisearch, until switched off: then nobody answers on the port. */
class MeiliProxy {
  private server: Server | undefined;
  private readonly sockets = new Set<Socket>();
  port = 0;

  constructor(private readonly target: URL) {}

  async on(): Promise<void> {
    this.server = createServer((client) => {
      const upstream = connect(Number(this.target.port), this.target.hostname);
      for (const socket of [client, upstream]) {
        this.sockets.add(socket);
        socket.on('close', () => this.sockets.delete(socket)).on('error', () => socket.destroy());
      }
      client.pipe(upstream).pipe(client);
    });
    await new Promise<void>((resolve) =>
      this.server?.listen(this.port, '127.0.0.1', () => {
        resolve();
      }),
    );
    this.port = (this.server.address() as AddressInfo).port;
  }

  async off(): Promise<void> {
    const closed = new Promise((resolve) => this.server?.close(resolve));
    for (const socket of this.sockets) socket.destroy();
    await closed;
  }
}

const known = <T>(map: Map<string, T>, slug: string): T => {
  const value = map.get(slug);
  if (value === undefined) throw new Error(`no ${slug}`);
  return value;
};

interface Fixture extends Omit<
  Partial<Prisma.ListingUncheckedCreateInput>,
  'categoryId' | 'cityId'
> {
  title: string;
  category?: string;
  city?: string;
}

/** An online listing, written like the API does: the row and its outbox event together. */
async function add({ category = 'home', city = 'mogadishu', ...data }: Fixture): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const place = known(cities, city);
    const { id } = await tx.listing.create({
      data: {
        sellerId,
        categoryId: known(categories, category),
        cityId: place.id,
        districtId: place.districts[0] ?? null,
        description: 'Something for the house, in good shape.',
        priceMinor: 5_000n,
        condition: 'good',
        status: 'active',
        publishedAt: hoursAgo(1),
        expiresAt: new Date(START + 20 * DAY),
        ...data,
      },
    });
    await events.statusChanged(tx, [{ listingId: id, from: null, to: 'active', actorId: null }]);
    return id;
  });
}

async function change(id: string, data: Prisma.ListingUncheckedUpdateInput): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { status } = await tx.listing.update({ where: { id }, data });
    await events.changed(tx, 'updated', [{ id, status }]);
  });
}

/** Empties the outbox, like the worker does. */
async function drain(): Promise<void> {
  while ((await drainer.drain()).taken > 0);
}

const get = (query: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url: `/v1/listings${query}`, headers });

async function search(query: string): Promise<SearchListingsResponse> {
  const response = await get(query);
  expect(response.statusCode, response.body).toBe(200);
  return SearchListingsResponseSchema.parse(response.json());
}
const titles = async (query: string) => (await search(query)).listings.map((l) => l.title);

/** Every page of a search. `between` runs after the first page. */
async function allPages(query: string, between?: () => Promise<unknown>) {
  const ids: string[] = [];
  let pages = 0;
  for (let cursor: string | null = ''; cursor !== null;) {
    const page: SearchListingsResponse = await search(
      `${query}${cursor === '' ? '' : `&cursor=${cursor}`}`,
    );
    ids.push(...page.listings.map((l) => l.id));
    cursor = page.nextCursor;
    pages += 1;
    if (pages === 1) await between?.();
    if (pages > 50) throw new Error('endless');
  }
  return ids;
}

/** The value of one metric line. */
async function metric(name: string): Promise<number> {
  const { body } = await app.inject({
    method: 'GET',
    url: '/metrics',
    headers: { authorization: `Bearer ${METRICS_TOKEN}` },
  });
  const line = body.split('\n').find((l) => l.startsWith(`${name} `));
  return line === undefined ? 0 : Number(line.slice(name.length + 1));
}

async function withMeiliOff(run: () => Promise<void>): Promise<void> {
  await proxy.off();
  try {
    await run();
  } finally {
    await proxy.on();
    // Until the circuit breaker lets requests through again.
    await expect
      .poll(async () => (await search('')).degraded, { timeout: 10_000, interval: 250 })
      .toBe(false);
  }
}

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_search' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  for (const { id, slug } of await prisma.category.findMany()) categories.set(slug, id);
  for (const { id, slug, districts } of await prisma.city.findMany({
    include: { districts: { orderBy: { slug: 'asc' } } },
  })) {
    cities.set(slug, { id, districts: districts.map((d) => d.id) });
  }
  sellerId = (
    await prisma.user.create({ data: { displayName: 'Seller', createdAt: hoursAgo(24 * 30) } })
  ).id;

  const base = loadTestConfig();
  const redisUrl = new URL(base.redisUrl);
  redisUrl.pathname = '/7';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  proxy = new MeiliProxy(new URL(base.meili.host));
  await proxy.on();

  const env = {
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    SMS_CONSOLE_ENABLED: 'true',
    MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.test/public',
    MEILI_LISTINGS_INDEX: `test_search_${randomUUID()}`,
    METRICS_TOKEN,
  };
  config = loadTestConfig(env);
  meili = new Meilisearch({ host: config.meili.host, apiKey: config.meili.apiKey });
  app = await createTestApp(
    loadTestConfig({ ...env, MEILI_HOST: `http://127.0.0.1:${String(proxy.port)}` }),
  );
  events = app.get(ListingEventsService);
  // The worker's parts without its loop, so tests decide when it runs.
  const worker = WorkerModule.forRoot(config);
  indexing = await NestFactory.createApplicationContext(
    {
      ...worker,
      imports: [
        ...(worker.imports ?? []).filter((m) => !/Worker|Expiry/.test('name' in m ? m.name : '')),
        SearchIndexerModule,
      ],
    },
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
  indexer = indexing.get(ListingIndexer);
  drainer = indexing.get(OutboxDrainer);
  await indexer.ensure();
});

afterAll(async () => {
  await app.close();
  await indexing.close();
  await dropSearchIndex(config);
  await proxy.off();
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

/** Each test starts with no listings, in the database and in the index. */
beforeEach(async () => {
  await prisma.outbox.deleteMany();
  await prisma.listing.deleteMany();
  await meili.index(config.meili.listingsIndex).deleteAllDocuments().waitTask();
  await redis.flushdb();
});

// These read many pages, which takes a while on a busy computer.
const MANY_PAGES = 120_000;

describe('words', () => {
  it('finds words in any of the three languages, with typing mistakes', async () => {
    await add({ title: 'Samsung Galaxy phone, black' });
    await add({ title: 'Taleefan iPhone 13 cusub' });
    await add({ title: 'هاتف شاومي مستعمل' });
    await add({ title: 'Wooden table' });
    await drain();
    for (const word of ['phone', 'taleefan', 'هاتف', 'TALEEFAN']) {
      expect((await titles(`?q=${encodeURIComponent(word)}`)).length, word).toBe(3);
    }
    expect(await titles('?q=samsng')).toEqual(['Samsung Galaxy phone, black']);
    expect(await titles('?q=iphone%2014&sort=newest')).toEqual([]);
  });

  it('finds descriptions and category names, titles first', async () => {
    await add({ title: 'Something else', description: 'Comes with a bicycle pump.' });
    await add({ title: 'Red bicycle' });
    await add({ title: 'Harry Potter', category: 'books' });
    await drain();
    expect(await titles('?q=bicycle')).toEqual(['Red bicycle', 'Something else']);
    const [name] = await prisma.categoryTranslation.findMany({
      where: { categoryId: known(categories, 'books'), locale: 'ar' },
    });
    // "الكتب", the books: the article must not count as a word that matches everywhere.
    expect(await titles(`?q=${encodeURIComponent(name?.name ?? '')}`)).toEqual(['Harry Potter']);
  });

  it('prefers the newer of two equal matches', async () => {
    await add({ title: 'Kettle', publishedAt: hoursAgo(50) });
    await add({ title: 'Kettle', publishedAt: hoursAgo(2) });
    await add({ title: 'Kettle', publishedAt: hoursAgo(90), bumpedAt: hoursAgo(1) });
    await drain();
    const { listings } = await search('?q=kettle');
    expect(listings.map((l) => l.publishedAt)).toEqual(
      [90, 2, 50].map((hours) => hoursAgo(hours).toISOString()),
    );
  });
});

/** 40 listings that differ in everything one can filter by. */
async function variety(): Promise<void> {
  const [first, second] = known(cities, 'mogadishu').districts;
  for (let i = 0; i < 40; i++) {
    const isPhone = i % 2 === 0;
    await add({
      title: `${isPhone ? 'Phone' : 'Novel'} number ${String(i)}`,
      category: isPhone ? 'smartphones' : 'books',
      ...(i % 5 === 0
        ? { city: 'hargeisa' }
        : { districtId: (i % 3 === 0 ? first : second) ?? null }),
      // Many equal prices and times: the ID has to decide.
      priceMinor: BigInt(1_000 * (i % 4) + 500),
      publishedAt: hoursAgo(1 + (i % 6)),
      ...(i % 7 === 0 ? { bumpedAt: hoursAgo(0.5) } : {}),
      condition: (['new', 'good', 'fair'] as const)[i % 3] ?? 'new',
      attributes: isPhone
        ? { brand: i % 4 === 0 ? 'samsung' : 'tecno', dual_sim: i % 8 === 0, model: 'X' }
        : { title: 'x', language: 'so' },
    });
  }
}

/** Searches that both engines must answer the same. */
const FILTERS = [
  '?limit=7',
  '?limit=7&sort=price_asc',
  '?limit=7&sort=price_desc',
  '?limit=7&category=mobile-phones',
  '?limit=7&category=smartphones&attrs[brand]=samsung',
  '?limit=7&attrs[brand]=samsung,tecno&attrs[dual_sim]=true',
  '?limit=7&attrs[dual_sim]=false&sort=price_asc',
  '?limit=7&city=hargeisa&condition=new,fair',
  '?limit=7&city=mogadishu&price_min=1500&price_max=2500&sort=price_desc',
  '?limit=7&q=phone&sort=newest',
];

describe('filters and sorting', () => {
  beforeEach(async () => {
    await variety();
    await drain();
  });

  it(
    'gives exactly what the database contains, page by page, for every filter and sort',
    { timeout: MANY_PAGES },
    async () => {
      const rows = await prisma.listing.findMany({ include: { category: true, city: true } });
      type Row = (typeof rows)[number];
      const attribute = (row: Row, key: string) => (row.attributes as Record<string, unknown>)[key];
      const isPhone = (row: Row) => row.category.slug === 'smartphones';
      const rank = (row: Row) => (row.bumpedAt ?? row.publishedAt ?? row.createdAt).getTime();
      const by =
        (key: (row: Row) => number, direction: 1 | -1) =>
        (a: Row, b: Row): number =>
          direction * (key(a) - key(b) || (a.id < b.id ? -1 : 1));
      const newest = by(rank, -1);
      const cheapest = by((row) => Number(row.priceMinor), 1);
      const dearest = by((row) => Number(row.priceMinor), -1);
      const expected: [(row: Row) => boolean, (a: Row, b: Row) => number][] = [
        [() => true, newest],
        [() => true, cheapest],
        [() => true, dearest],
        [isPhone, newest],
        [(row) => attribute(row, 'brand') === 'samsung', newest],
        [(row) => attribute(row, 'dual_sim') === true, newest],
        [(row) => attribute(row, 'dual_sim') === false, cheapest],
        [(row) => row.city.slug === 'hargeisa' && row.condition !== 'good', newest],
        [
          (row) =>
            row.city.slug === 'mogadishu' && row.priceMinor >= 1500n && row.priceMinor <= 2500n,
          dearest,
        ],
        [isPhone, newest],
      ];
      for (const [i, query] of FILTERS.entries()) {
        const [keep, order] = expected[i] ?? [() => false, newest];
        const wanted = rows.filter(keep).sort(order);
        expect(wanted.length, query).toBeGreaterThan(0);
        expect(await allPages(query), query).toEqual(wanted.map((row) => row.id));
      }
    },
  );

  it('counts results per filter value', async () => {
    const count = (where: Prisma.ListingWhereInput) => prisma.listing.count({ where });
    const phones = { category: { slug: 'smartphones' } };
    const { facets, total, degraded } = await search(
      '?facets=1&category=smartphones&city=mogadishu&attrs[brand]=samsung',
    );
    const mogadishu = { city: { slug: 'mogadishu' } };
    const brand = (value: string) => ({ attributes: { path: ['brand'], equals: value } });
    expect(degraded).toBe(false);
    expect(total).toBe(await count({ ...phones, ...mogadishu, ...brand('samsung') }));
    // Other brands and cities keep their counts, or nobody could switch to them.
    const byValue = (list: { value: string; count: number }[] = []) =>
      Object.fromEntries(list.map(({ value, count: n }) => [value, n]));
    expect(byValue(facets?.attributes.brand)).toEqual({
      samsung: await count({ ...phones, ...mogadishu, ...brand('samsung') }),
      tecno: await count({ ...phones, ...mogadishu, ...brand('tecno') }),
    });
    expect(byValue(facets?.cities)).toEqual({
      [known(cities, 'mogadishu').id]: total,
      [known(cities, 'hargeisa').id]: await count({
        ...phones,
        ...brand('samsung'),
        city: { slug: 'hargeisa' },
      }),
    });
    expect(facets?.categories).toEqual([]);
    expect(facets?.districts.reduce((sum, d) => sum + d.count, 0)).toBe(total);
    expect(facets?.conditions.reduce((sum, c) => sum + c.count, 0)).toBe(total);
    expect(facets?.price).toEqual({ min: 500, max: 500 });

    const district = known(cities, 'mogadishu').districts[0] ?? '';
    const narrow = (await search(`?facets=1&city=mogadishu&district=${district}`)).facets;
    expect(narrow?.cities).toHaveLength(2);

    const everything = (await search('?facets=1')).facets;
    expect(byValue(everything?.categories)).toEqual({
      [known(categories, 'mobile-phones')]: 20,
      [known(categories, 'books')]: 20,
    });
    expect((await search('')).facets).toBeNull();
  });

  it(
    'neither repeats nor skips listings that stay, while others come and go',
    { timeout: MANY_PAGES },
    async () => {
      for (const query of ['?limit=6', '?limit=6&sort=price_asc', '?limit=6&q=phone']) {
        const before = await allPages(query);
        const first = before.slice(0, 6);
        const gone = before[20] ?? before.at(-1) ?? '';
        const after = await allPages(query, async () => {
          await add({ title: 'Phone just in', publishedAt: new Date(), priceMinor: 1n });
          if (!query.includes('q=')) await change(first[0] ?? '', { status: 'sold' });
          await change(gone, { status: 'removed' });
          await drain();
        });
        expect(new Set(after).size, query).toBe(after.length);
        expect(after, query).toEqual(before.filter((id) => id !== gone));
        await prisma.listing.updateMany({
          where: { status: { not: 'active' } },
          data: { status: 'active' },
        });
        await prisma.listing.deleteMany({ where: { title: 'Phone just in' } });
        await indexer.rebuild();
      }
    },
  );

  it('explains wrong parameters', async () => {
    const paths = async (query: string) => {
      const response = await get(query);
      expect(response.statusCode, query).toBe(400);
      const { code, details } = response.json<ErrorResponse>().error;
      expect(code).toBe('VALIDATION_FAILED');
      return (details as { path: string }[]).map((d) => d.path);
    };
    expect(await paths('?category=nonsense&city=atlantis')).toEqual(['category', 'city']);
    expect(await paths('?attrs[wheels]=4')).toEqual(['attrs.wheels']);
    expect(await paths('?price_min=5&price_max=1')).toEqual(['price_max']);
    expect(await paths('?cursor=abc')).toEqual(['cursor']);
    const { nextCursor } = await search('?limit=1');
    expect(await paths(`?limit=1&city=mogadishu&cursor=${nextCursor ?? ''}`)).toEqual(['cursor']);
  });
});

describe('without Meilisearch', () => {
  it(
    'searches in Postgres: same filters, sorts and cursors, but no facets',
    { timeout: MANY_PAGES },
    async () => {
      await variety();
      await drain();
      const expected = await Promise.all(FILTERS.map((query) => allPages(query)));
      const half = await search('?limit=7&sort=price_asc');
      const fallbacks = async () =>
        (await metric('celis_search_fallback_total{reason="unreachable"}')) +
        (await metric('celis_search_fallback_total{reason="paused"}'));
      const before = await fallbacks();

      await withMeiliOff(async () => {
        const page = await search('?facets=1');
        expect(page).toMatchObject({ degraded: true, facets: null, total: null });
        for (const [i, query] of FILTERS.entries()) {
          expect(await allPages(query), query).toEqual(expected[i]);
        }
        // A visitor who was on page 1 when it happened.
        const next = await search(`?limit=7&sort=price_asc&cursor=${half.nextCursor ?? ''}`);
        expect(next.listings.map((l) => l.id)).toEqual(expected[1]?.slice(7, 14));
        expect(await fallbacks()).toBeGreaterThan(before);
        expect(await metric('celis_search_requests_total{engine="postgres"}')).toBeGreaterThan(0);

        // Waiting for the dead server happens once, not for every visitor.
        const started = performance.now();
        await search('?q=phone');
        expect(performance.now() - started).toBeLessThan(1_000);
      });
    },
  );

  it('finds titles with small mistakes, best match first, and hides what is offline', async () => {
    const card = await add({ title: 'Samsung Galaxy A15' });
    await add({ title: '100% cotton_shirt' });
    await add({ title: 'Samsung sold', status: 'sold' });
    await add({ title: 'Samsung expired', expiresAt: hoursAgo(1) });
    await withMeiliOff(async () => {
      expect((await search('?q=samsng')).listings.map((l) => l.id)).toEqual([card]);
      expect(await titles('?q=galaxy%20a15')).toEqual(['Samsung Galaxy A15']);
      expect(await titles('?q=100%25')).toEqual(['100% cotton_shirt']);
      expect(await titles('?q=%25')).toEqual(['100% cotton_shirt']);
      expect(await titles(`?q=${encodeURIComponent("'; DROP TABLE listings; --")}`)).toEqual([]);
    });
  });

  it('also covers a missing index', async () => {
    await add({ title: 'Lonely lamp' });
    await meili.deleteIndex(config.meili.listingsIndex).waitTask();
    const page = await search('');
    expect([page.degraded, page.listings.length]).toEqual([true, 1]);
    expect(await metric('celis_search_fallback_total{reason="refused"}')).toBeGreaterThan(0);
    // The worker notices and builds it again, complete and with its settings.
    await indexer.ensure();
    await expect
      .poll(async () => (await search('?facets=1')).degraded, { timeout: 10_000, interval: 250 })
      .toBe(false);
    expect(await titles('?q=lamp')).toEqual(['Lonely lamp']);
  });
});

describe('indexing', () => {
  it('removes listings that go offline in any way', async () => {
    const make = (title: string) => add({ title });
    const ids = {
      sold: await make('Sold'),
      removed: await make('Removed'),
      expired: await make('Expired'),
      review: await make('Review'),
      stays: await make('Stays'),
      overdue: await make('Overdue'),
    };
    await drain();
    expect((await search('')).listings).toHaveLength(6);
    await change(ids.sold, { status: 'sold' });
    await change(ids.removed, { status: 'removed' });
    await change(ids.expired, { status: 'expired' });
    await change(ids.review, { status: 'pending_review' });
    await drain();
    expect((await titles('')).sort()).toEqual(['Overdue', 'Stays']);

    // Nobody touched it, its time simply ran out: filtered while searching.
    await change(ids.overdue, { expiresAt: new Date(Date.now() + 1_000) });
    await drain();
    await expect.poll(() => titles(''), { timeout: 5_000 }).toEqual(['Stays']);

    await prisma.user.update({ where: { id: sellerId }, data: { status: 'banned' } });
    try {
      await change(ids.stays, {});
      await drain();
      expect(await titles('')).toEqual([]);
    } finally {
      await prisma.user.update({ where: { id: sellerId }, data: { status: 'active' } });
    }
  });

  it('never works on the same changes twice at once, and leaves other rows alone', async () => {
    for (let i = 0; i < 5; i++) await add({ title: `Parallel ${String(i)}` });
    await prisma.outbox.create({
      data: { aggregate: 'notification', aggregateId: randomUUID(), event: 'x', payload: {} },
    });
    const results = await Promise.all([drainer.drain(), drainer.drain(), drainer.drain()]);
    expect(results.reduce((sum, r) => sum + r.taken, 0)).toBe(5);
    await drain();
    const left = await prisma.outbox.findMany({ where: { processedAt: null } });
    expect(left.map((r) => r.aggregate)).toEqual(['notification']);
  });

  it('reports how far behind the index is', async () => {
    await add({ title: 'Waiting' });
    await prisma.outbox.updateMany({ data: { createdAt: hoursAgo(1) } });
    expect(await metric('celis_search_outbox_pending')).toBe(1);
    expect(await metric('celis_search_outbox_lag_seconds')).toBeGreaterThan(3500);
    await drain();
    expect(await metric('celis_search_outbox_pending')).toBe(0);
    expect(await metric('celis_search_outbox_lag_seconds')).toBe(0);
    const denied = await app.inject({ method: 'GET', url: '/metrics' });
    expect(denied.statusCode).toBe(404);
  });

  it('deletes processed outbox rows after a week', async () => {
    await add({ title: 'Old' });
    await add({ title: 'Fresh' });
    await drain();
    const [old] = await prisma.outbox.findMany({ orderBy: { id: 'asc' } });
    await prisma.outbox.update({
      where: { id: old?.id ?? '' },
      data: { processedAt: hoursAgo(8 * 24) },
    });
    expect(await drainer.deleteOld()).toBe(1);
    expect(await prisma.outbox.count()).toBe(1);
  });
});

describe('reindex', () => {
  it('swaps in a complete index while searches go on and listings change', async () => {
    await variety();
    await drain();
    // Only in the old index: must be gone afterwards.
    const ghost = randomUUID();
    const index = meili.index(config.meili.listingsIndex);
    const { results: some } = await index.getDocuments({ limit: 1 });
    await index.addDocuments([{ ...some[0], id: ghost }]).waitTask();
    expect((await search('?limit=50')).listings).toHaveLength(41);
    // A change that nobody told the index about.
    const [silent] = await prisma.listing.findMany({ take: 1 });
    await prisma.listing.update({
      where: { id: silent?.id ?? '' },
      data: { title: 'Repaired title' },
    });
    await prisma.outbox.updateMany({ data: { deadAt: new Date(), processedAt: null } });

    const state = { done: false };
    const sizes: number[] = [];
    const watch = (async () => {
      while (!state.done) {
        const page = await search('?limit=50');
        expect(page.degraded).toBe(false);
        sizes.push(page.listings.length);
      }
    })();
    const rebuilding = indexer.rebuild();
    const late = await add({ title: 'Added during the reindex' });
    const result = await rebuilding;
    state.done = true;
    await watch;
    await drain();

    expect(result.rejected).toEqual([]);
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(40);
    const { listings } = await search('?limit=50');
    expect(listings).toHaveLength(41);
    expect(listings.map((l) => l.id)).toContain(late);
    expect(listings.map((l) => l.id)).not.toContain(ghost);
    expect(listings.map((l) => l.title)).toContain('Repaired title');
    expect(await metric('celis_search_outbox_dead')).toBe(0);
    const { results } = await meili.getRawIndexes({ limit: 1000 });
    expect(
      results.map((i) => i.uid).filter((uid) => uid.startsWith(config.meili.listingsIndex)),
    ).toEqual([config.meili.listingsIndex]);
  });
});

describe('feed', () => {
  it('sends 20 cards in at most 15 KB, compressed', async () => {
    const variants = () =>
      Object.fromEntries(
        VARIANT_NAMES.map((name) => [
          name,
          {
            key: `media/${randomUUID()}/${name}-${randomBytes(6).toString('hex')}.webp`,
            w: 400,
            h: 300,
            bytes: 20_000,
          },
        ]),
      );
    const words = 'كرسي خشبي Samsung taleefan cusub oo aad u fiican طاولة مستعملة black Mogadishu';
    for (let i = 0; i < 21; i++) {
      // The longest title allowed, with random text that does not compress.
      const title = `${words.slice(i, i + 40)} ${randomBytes(15).toString('hex')}`.slice(0, 70);
      const media = await prisma.media.create({
        data: {
          ownerId: sellerId,
          kind: 'listing',
          status: 'ready',
          storageKeyOriginal: `t/${randomUUID()}`,
          blurhash: randomBytes(14).toString('hex'),
          variants: variants(),
        },
      });
      await add({ title, media: { create: { mediaId: media.id, position: 0 } } });
    }
    await drain();
    const response = await get('?fields=card&locale=ar', { 'accept-encoding': 'gzip' });
    expect(response.headers['content-encoding']).toBe('gzip');
    const page = SearchListingsResponseSchema.parse(
      JSON.parse(gunzipSync(response.rawPayload).toString()),
    );
    expect(page.listings).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();
    expect(page.listings[0]).toMatchObject({
      city: 'مقديشو',
      image: expect.stringMatching(
        /^https:\/\/cdn\.celis\.test\/public\/media\/.*\/card-/,
      ) as string,
    });
    const plain = (await get('?fields=card&locale=ar')).rawPayload.length;
    const brotli = (await get('?fields=card&locale=ar', { 'accept-encoding': 'br' })).rawPayload
      .length;
    // eslint-disable-next-line no-console -- the size is part of the test report
    console.info(
      `feed page of 20 cards: ${String(response.rawPayload.length)} B gzip, ${String(brotli)} B brotli, ${String(plain)} B plain`,
    );
    expect(response.rawPayload.length).toBeLessThanOrEqual(15_000);
  });

  it('answers 304 when nothing changed', async () => {
    await add({ title: 'Same as before' });
    await drain();
    const first = await get('');
    expect(first.headers['cache-control']).toBe('public, no-cache');
    const again = await get('', { 'if-none-match': String(first.headers.etag) });
    expect([again.statusCode, again.body]).toEqual([304, '']);
    await add({ title: 'Something new' });
    await drain();
    const changed = await get('', { 'if-none-match': String(first.headers.etag) });
    expect(changed.statusCode).toBe(200);
  });
});

describe('with the real worker', () => {
  it('shows a published listing within 5 seconds, and hides it again once removed', async () => {
    const deviceId = randomUUID();
    const phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
    const post = (url: string, payload?: object, headers: Record<string, string> = {}) =>
      app.inject({
        method: 'POST',
        url: `/v1${url}`,
        headers: { 'x-device-id': deviceId, ...headers },
        ...(payload ? { payload } : {}),
      });
    await post('/auth/otp/request', { phone });
    const sms = app.get(SmsRouter).provider('console') as ConsoleSmsProvider;
    const code = /\b(\d{6})\b/.exec(sms.lastTo(phone)?.message ?? '')?.[1];
    const signedIn = OtpVerifyResponseSchema.parse(
      (
        await post('/auth/otp/verify', {
          phone,
          code,
          deviceId,
          platform: 'web',
          consent: LEGAL_VERSIONS,
        })
      ).json(),
    );
    const ownerId = signedIn.user.id;
    await prisma.user.update({ where: { id: ownerId }, data: { createdAt: hoursAgo(24 * 30) } });
    const variant = { key: 'media/x/card.webp', w: 1, h: 1, bytes: 1 };
    const media = await prisma.media.create({
      data: {
        ownerId,
        kind: 'listing',
        status: 'ready',
        storageKeyOriginal: `t/${randomUUID()}`,
        phash: randomBytes(8).toString('hex'),
        variants: Object.fromEntries(VARIANT_NAMES.map((name) => [name, variant])),
      },
    });
    const auth = { authorization: `Bearer ${signedIn.accessToken}` };

    const worker = await NestFactory.createApplicationContext(
      WorkerModule.forRoot(config),
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
      { logger: false },
    );
    try {
      const created = await post(
        '/listings',
        {
          categoryId: known(categories, 'furniture'),
          title: 'Unmistakable wardrobe',
          description: 'Three doors, one mirror, no scratches.',
          priceMinor: 9_000,
          condition: 'good',
          cityId: known(cities, 'mogadishu').id,
          mediaIds: [media.id],
        },
        { ...auth, 'idempotency-key': randomUUID() },
      );
      expect(created.statusCode, created.body).toBe(201);
      const { id } = created.json<Listing>();
      const published = await post(`/listings/${id}/publish`, undefined, auth);
      expect(published.json<Listing>().status).toBe('active');

      const seen = async () => (await search('?q=armaajo')).listings.map((l) => l.id);
      const started = performance.now();
      await expect.poll(seen, { timeout: 5_000, interval: 50 }).toEqual([id]);
      // eslint-disable-next-line no-console -- the time is part of the test report
      console.info(`searchable after ${String(Math.round(performance.now() - started))} ms`);

      const removed = await app.inject({
        method: 'DELETE',
        url: `/v1/listings/${id}`,
        headers: { 'x-device-id': deviceId, ...auth },
      });
      expect(removed.statusCode).toBe(204);
      await expect.poll(seen, { timeout: 5_000, interval: 50 }).toEqual([]);
    } finally {
      await worker.close();
    }
  });
});

describe('sitemap', () => {
  const read = async (path: string) => {
    const response = await app.inject({ method: 'GET', url: `/v1/sitemap${path}` });
    expect(response.statusCode, response.body).toBe(200);
    return response.json<unknown>();
  };

  it('has every listing online, and the places where they are', async () => {
    expect(await read('')).toEqual({ listingPages: 0, places: [] });
    const banned = await prisma.user.create({ data: { displayName: 'Bad', status: 'banned' } });
    const online = [
      await add({ title: 'Kettle one', bumpedAt: hoursAgo(0.5) }),
      await add({ title: 'Kettle two' }),
      await add({ title: 'Novel', category: 'books', city: 'hargeisa', expiresAt: null }),
    ];
    await add({ title: 'Expired', category: 'office', expiresAt: hoursAgo(1) });
    await add({ title: 'Sold', category: 'office', status: 'sold' });
    await add({ title: 'Of a banned seller', category: 'office', sellerId: banned.id });

    // No worker has run: it reads the database, not the search index.
    expect(SitemapResponseSchema.parse(await read(''))).toEqual({
      listingPages: 1,
      places: [
        { city: 'hargeisa', category: 'books', lastListedAt: hoursAgo(1).toISOString() },
        { city: 'mogadishu', category: 'home', lastListedAt: hoursAgo(0.5).toISOString() },
      ],
    });
    const { listings } = SitemapListingsResponseSchema.parse(await read('/listings'));
    expect(listings.map(({ id }) => id)).toEqual([...online].sort());
    expect(listings.map(({ title }) => title)).toContain('Kettle one');
    expect(await read('/listings?page=1')).toEqual({ listings: [] });
  });

  it('comes in pages', async () => {
    const place = known(cities, 'mogadishu');
    await prisma.listing.createMany({
      data: Array.from({ length: SITEMAP_PAGE_SIZE + 1 }, (_, i) => ({
        sellerId,
        categoryId: known(categories, 'home'),
        cityId: place.id,
        title: `Cup ${String(i)}`,
        description: 'x',
        priceMinor: 100n,
        condition: 'good' as const,
        status: 'active' as const,
      })),
    });
    expect(await read('')).toMatchObject({ listingPages: 2 });
    const pages = [await read('/listings'), await read('/listings?page=1')].map(
      (page) => SitemapListingsResponseSchema.parse(page).listings,
    );
    expect(pages.map((page) => page.length)).toEqual([SITEMAP_PAGE_SIZE, 1]);
    expect(new Set(pages.flat().map(({ id }) => id)).size).toBe(SITEMAP_PAGE_SIZE + 1);
  });

  it('refuses a page that is no number', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/sitemap/listings?page=-1' });
    expect(response.statusCode).toBe(400);
  });
});
