// Favorites, saved searches, contact, reports, blocks, trust and devices end to end:
// throwaway Postgres database, an own search index, Redis database index 6 (flushed),
// and the real worker, which keeps the index up to date.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { Meilisearch } from 'meilisearch';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ContactSchema,
  FavoritesPageSchema,
  LEGAL_VERSIONS,
  ListingDetailSchema,
  ListingSchema,
  MAX_SAVED_SEARCHES,
  OtpVerifyResponseSchema,
  PublicProfileSchema,
  ReportPageSchema,
  ReportSchema,
  SAFETY_TIP_IDS,
  SavedSearchListSchema,
  SavedSearchSchema,
  SearchListingsResponseSchema,
  SellerListingsSchema,
  VARIANT_NAMES,
} from '@celis/contracts';
import type { ErrorResponse } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { ListingEventsService } from '../src/modules/listings/index.js';
import { ListingIndexer } from '../src/modules/search/index.js';
import { TrustService } from '../src/modules/trust/index.js';
import { WorkerModule } from '../src/worker.module.js';

import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { ListingStatus, Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

let app: NestFastifyApplication;
/** The same API while Meilisearch is down. */
let degradedApp: NestFastifyApplication;
let worker: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let trust: TrustService;
let events: ListingEventsService;
let place: { cityId: string; districtId: string };
const categories = new Map<string, string>();

interface User {
  id: string;
  phone: string;
  token: string;
  deviceId: string;
}

const call = (
  user: User | null,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  payload?: object,
  target = app,
) =>
  target.inject({
    method,
    url: `/v1${path}`,
    headers: user ? { authorization: `Bearer ${user.token}`, 'x-device-id': user.deviceId } : {},
    ...(payload ? { payload } : {}),
  });
type Response = Awaited<ReturnType<typeof call>>;

const failure = (response: Response) => [
  response.statusCode,
  response.json<ErrorResponse>().error.code,
];
const ok = async (response: Promise<Response>, status = 204) => {
  const result = await response;
  expect(result.statusCode, result.body).toBe(status);
  return result;
};

async function signUp(
  options: { ageDays?: number; deviceId?: string; phone?: string } = {},
): Promise<User> {
  const { ageDays = 20, deviceId = randomUUID() } = options;
  const phone = options.phone ?? `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, headers: { 'x-device-id': deviceId }, payload });
  await redis.flushdb();
  await post('/v1/auth/otp/request', { phone });
  const sms = app.get(SmsRouter).provider('console') as ConsoleSmsProvider;
  const code = /\b(\d{6})\b/.exec(sms.lastTo(phone)?.message ?? '')?.[1];
  const response = await post('/v1/auth/otp/verify', {
    phone,
    code,
    deviceId,
    platform: 'web',
    consent: LEGAL_VERSIONS,
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = OtpVerifyResponseSchema.parse(response.json());
  const { id } = body.user;
  await prisma.user.update({ where: { id }, data: { createdAt: ago(ageDays) } });
  return { id, phone, token: body.accessToken, deviceId };
}

/** An online listing, written like the API does: the row, its history and its outbox event. */
async function list(
  seller: User,
  over: Partial<Prisma.ListingUncheckedCreateInput> = {},
): Promise<string> {
  const media = await prisma.media.create({
    data: {
      ownerId: seller.id,
      kind: 'listing',
      status: 'ready',
      storageKeyOriginal: `t/${randomUUID()}`,
      blurhash: 'LEHV6n',
      phash: randomBytes(8).toString('hex'),
      variants: Object.fromEntries(
        VARIANT_NAMES.map((name) => [name, { key: `m/${name}.webp`, w: 4, h: 3, bytes: 9 }]),
      ),
    },
  });
  return prisma.$transaction(async (tx) => {
    const { id, status } = await tx.listing.create({
      data: {
        sellerId: seller.id,
        categoryId: categories.get('furniture') ?? '',
        ...place,
        title: `Table ${randomBytes(4).toString('hex')}`,
        description: 'Solid wood, a few scratches.',
        priceMinor: 4_000n,
        condition: 'good',
        status: 'active',
        publishedAt: new Date(),
        expiresAt: ago(-20),
        media: { create: { mediaId: media.id, position: 0 } },
        ...over,
      },
    });
    await events.statusChanged(tx, [{ listingId: id, from: null, to: status, actorId: seller.id }]);
    return id;
  });
}

const contact = (user: User | null, listingId: string, body: object = { channel: 'call' }) =>
  call(user, 'POST', `/listings/${listingId}/contact`, body);
const report = (user: User, targetId: string, over: object = {}) =>
  call(user, 'POST', '/reports', { targetType: 'listing', targetId, reason: 'scam', ...over });
const block = (user: User, other: User) => ok(call(user, 'POST', `/blocks/${other.id}`));
const listingRow = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id } });
const scoreOf = async (user: User) =>
  (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).trustScore;
const trustLog = async (user: User) =>
  (
    await prisma.auditLog.findMany({
      where: { action: 'trust.changed', entityId: user.id },
      orderBy: { id: 'asc' },
    })
  ).map(({ actorId, diff }) => {
    expect(actorId).toBeNull();
    const { from, to, reason } = diff as { from: number; to: number; reason: string };
    return `${String(from)}>${String(to)} ${reason}`;
  });

async function search(user: User | null, query: string, target = app) {
  const response = await call(user, 'GET', `/listings?${query}`, undefined, target);
  expect(response.statusCode, response.body).toBe(200);
  return { response, page: SearchListingsResponseSchema.parse(response.json()) };
}
const found = async (user: User | null, query: string, target = app) =>
  (await search(user, query, target)).page.listings.map((l) => l.id);
/** Waits for the worker to put the listing into the index. */
const indexed = (id: string, query: string) =>
  expect
    .poll(async () => (await found(null, query)).includes(id), { timeout: 15_000, interval: 100 })
    .toBe(true);

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_engagement' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  for (const { id, slug } of await prisma.category.findMany()) categories.set(slug, id);
  const city = await prisma.city.findUniqueOrThrow({
    where: { slug: 'mogadishu' },
    include: { districts: { take: 1 } },
  });
  place = { cityId: city.id, districtId: city.districts[0]?.id ?? '' };

  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/6';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  const env = {
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    SMS_CONSOLE_ENABLED: 'true',
    MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.test/public',
    WEB_BASE_URL: 'https://celis.test/',
    MEILI_LISTINGS_INDEX: `test_engagement_${randomUUID()}`,
  };
  config = loadTestConfig(env);
  app = await createTestApp(config);
  degradedApp = await createTestApp(loadTestConfig({ ...env, MEILI_HOST: 'http://127.0.0.1:1' }));
  worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
  trust = app.get(TrustService);
  events = app.get(ListingEventsService);
}, 60_000);

afterAll(async () => {
  await worker.close();
  await dropSearchIndex(config);
  await degradedApp.close();
  await app.close();
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

/** Rate-limit counters only: BullMQ keys belong to the running worker. */
beforeEach(async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
});

describe('favorites', () => {
  it('adds and removes, counts each user once, and can be repeated', async () => {
    const [seller, a, b] = [await signUp(), await signUp(), await signUp()];
    const id = await list(seller);
    const { updatedAt } = await listingRow(id);
    const path = `/favorites/${id}`;
    await Promise.all([1, 2, 3].map(() => ok(call(a, 'POST', path))));
    await ok(call(b, 'POST', path));
    expect(await listingRow(id)).toMatchObject({ favoriteCount: 2, updatedAt });
    await Promise.all([1, 2].map(() => ok(call(a, 'DELETE', path))));
    expect((await listingRow(id)).favoriteCount).toBe(1);
    expect((await call(null, 'POST', path)).statusCode).toBe(401);
  });

  it('lists cards page by page, without listings that are gone', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    const ids: string[] = [];
    for (let i = 0; i < 5; i++)
      ids.push(await list(seller, { title: `Chair number ${String(i)}` }));
    for (const id of ids) await ok(call(buyer, 'POST', `/favorites/${id}`));
    // Equal times: the ID decides.
    await prisma.favorite.updateMany({ where: { userId: buyer.id }, data: { createdAt: ago(1) } });
    const [sold, soldLongAgo, removed, ...others] = ids as [string, string, string, string, string];
    await prisma.listing.update({ where: { id: sold }, data: { status: 'sold', soldAt: ago(1) } });
    await prisma.listing.update({
      where: { id: soldLongAgo },
      data: { status: 'sold', soldAt: ago(8) },
    });
    await prisma.listing.update({ where: { id: removed }, data: { status: 'removed' } });

    const page = async (query: string) =>
      FavoritesPageSchema.parse((await call(buyer, 'GET', `/me/favorites?${query}`)).json());
    const first = await page('limit=2&locale=ar');
    const second = await page(`limit=2&locale=ar&cursor=${first.nextCursor ?? ''}`);
    expect(first.listings).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const all = [...first.listings, ...second.listings];
    expect(all.map((l) => l.id)).toEqual([sold, ...others].sort().reverse());
    expect(all.find((l) => l.id === sold)?.status).toBe('sold');
    expect(all.find((l) => l.id === others[0])).toMatchObject({
      status: 'active',
      title: 'Chair number 3',
      priceMinor: 4_000,
      currency: 'USD',
      city: 'مقديشو',
      image: 'https://cdn.celis.test/public/m/card.webp',
      blurhash: 'LEHV6n',
    });
    expect(failure(await call(buyer, 'GET', '/me/favorites?cursor=x'))).toEqual([
      400,
      'VALIDATION_FAILED',
    ]);
  });

  it('only takes listings that are online', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    const add = async (id: string) => failure(await call(buyer, 'POST', `/favorites/${id}`));
    expect(await add(randomUUID())).toEqual([404, 'NOT_FOUND']);
    expect(await add(await list(seller, { status: 'pending_review' }))).toEqual([404, 'NOT_FOUND']);
    expect(await add(await list(seller, { status: 'sold', soldAt: new Date() }))).toEqual([
      409,
      'LISTING_STATE_INVALID',
    ]);
  });
});

describe('saved searches', () => {
  const save = (user: User, query: object, notify?: boolean) =>
    call(user, 'POST', '/saved-searches', { query, ...(notify === undefined ? {} : { notify }) });

  it('stores, lists and deletes', async () => {
    const [user, stranger] = [await signUp(), await signUp()];
    const query = {
      q: 'samsung',
      category: 'smartphones',
      city: 'mogadishu',
      price_max: 20_000,
      attrs: { brand: ['samsung', 'tecno'] },
    };
    const saved = SavedSearchSchema.parse((await ok(save(user, query), 201)).json());
    expect(saved).toMatchObject({ query, notify: true });
    // Again, for example after a lost connection: the same one.
    const again = SavedSearchSchema.parse((await ok(save(user, query, false), 201)).json());
    expect(again).toEqual({ ...saved, notify: false });
    const other = SavedSearchSchema.parse((await ok(save(user, { q: 'tv' }), 201)).json());

    const mine = async (who: User) =>
      SavedSearchListSchema.parse((await call(who, 'GET', '/saved-searches')).json()).savedSearches;
    expect((await mine(user)).map((s) => s.id)).toEqual([other.id, saved.id]);
    expect(await mine(stranger)).toEqual([]);
    const path = `/saved-searches/${saved.id}`;
    expect((await call(stranger, 'DELETE', path)).statusCode).toBe(404);
    await ok(call(user, 'DELETE', path));
    expect((await call(user, 'DELETE', path)).statusCode).toBe(404);
    expect(await mine(user)).toHaveLength(1);
  });

  it('refuses filters that do not exist, and more than the limit', async () => {
    const user = await signUp();
    const response = await save(user, { category: 'nonsense', attrs: { wheels: ['4'] } });
    expect(failure(response)).toEqual([400, 'VALIDATION_FAILED']);
    const { details } = response.json<ErrorResponse>().error;
    expect((details as { path: string }[]).map((d) => d.path)).toEqual([
      'query.category',
      'query.attrs.wheels',
    ]);
    expect((await save(user, {})).statusCode).toBe(400);

    await prisma.savedSearch.createMany({
      data: Array.from({ length: MAX_SAVED_SEARCHES - 1 }, (_, i) => ({
        userId: user.id,
        query: { q: `word ${String(i)}` },
      })),
    });
    const results = await Promise.all([save(user, { q: 'one' }), save(user, { q: 'two' })]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });
});

describe('contact', () => {
  let seller: User;
  let buyer: User;
  let id: string;
  beforeEach(async () => {
    [seller, buyer] = [await signUp(), await signUp()];
    id = await list(seller, { title: 'Sofa & table 50% off' });
  });
  const logged = () => prisma.contactEvent.findMany({ where: { buyerId: buyer.id } });

  it('gives number, WhatsApp link and safety tips, and logs it', async () => {
    const response = await ok(contact(buyer, id, { channel: 'whatsapp', locale: 'en' }), 200);
    expect(response.headers).toMatchObject({
      'cache-control': 'no-store',
      'ratelimit-limit': '60',
      'ratelimit-remaining': '59',
    });
    const body = ContactSchema.parse(response.json());
    expect(body.phone).toBe(seller.phone);
    const url = new URL(body.whatsappUrl ?? '');
    expect(url.origin + url.pathname).toBe(`https://wa.me/${seller.phone.slice(1)}`);
    expect(url.searchParams.get('text')).toContain(
      `Sofa & table 50% off\nhttps://celis.test/listing/${id}`,
    );
    expect(body.safetyTips.map((tip) => tip.id)).toEqual(SAFETY_TIP_IDS);
    expect(body.safetyTips[0]?.text).toBe('Meet in a public place.');
    expect(await logged()).toMatchObject([{ listingId: id, channel: 'whatsapp' }]);
    const device = await prisma.deviceFingerprint.findFirstOrThrow({
      where: { userId: buyer.id, deviceId: buyer.deviceId },
    });
    expect(device.lastSeen > device.firstSeen).toBe(true);
  });

  it("uses the buyer's own language by default", async () => {
    await prisma.user.update({ where: { id: buyer.id }, data: { locale: 'ar' } });
    const body = ContactSchema.parse((await contact(buyer, id)).json());
    expect(body.safetyTips[0]?.text).toMatch(/[\u0600-\u06ff]/);
  });

  describe('is refused', () => {
    // Every refusal leaves no trace and costs nothing of the daily limit.
    afterEach(async () => {
      expect(await logged()).toEqual([]);
      expect(await redis.keys('rl:contact-reveal:*')).toEqual([]);
    });

    it('without signing in', async () => {
      expect(failure(await contact(null, id))).toEqual([401, 'UNAUTHENTICATED']);
    });

    it('without a verified phone number', async () => {
      await prisma.userIdentity.updateMany({
        where: { userId: buyer.id },
        data: { type: 'email', valueNormalized: `${randomUUID()}@celis.test` },
      });
      expect(failure(await contact(buyer, id))).toEqual([403, 'PHONE_REQUIRED']);
    });

    it('for your own listing', async () => {
      expect(failure(await contact(seller, id))).toEqual([403, 'SELF_ACTION_NOT_ALLOWED']);
    });

    it('when the seller blocked you, without telling you', async () => {
      await block(seller, buyer);
      expect(failure(await contact(buyer, id))).toEqual([404, 'NOT_FOUND']);
    });

    it('when you blocked the seller', async () => {
      await block(buyer, seller);
      expect(failure(await contact(buyer, id))).toEqual([403, 'USER_BLOCKED']);
    });

    it.each([
      ['draft', {}, 404],
      ['pending_review', {}, 404],
      ['rejected', {}, 404],
      ['removed', {}, 404],
      ['expired', {}, 404],
      ['active', { expiresAt: ago(0.01) }, 404],
      ['sold', { soldAt: ago(8) }, 404],
      ['sold', { soldAt: ago(1) }, 409],
    ] as [ListingStatus, object, number][])(
      'for a listing that is %s %j',
      async (status, dates, code) => {
        await prisma.listing.update({ where: { id }, data: { status, ...dates } });
        expect((await contact(buyer, id)).statusCode).toBe(code);
      },
    );

    it('when the seller is banned', async () => {
      await prisma.user.update({ where: { id: seller.id }, data: { status: 'banned' } });
      expect(failure(await contact(buyer, id))).toEqual([404, 'NOT_FOUND']);
    });

    it('for a channel the seller does not use', async () => {
      const contactPrefs = { call: false, whatsapp: true, chat: false };
      await prisma.listing.update({ where: { id }, data: { contactPrefs } });
      const response = await contact(buyer, id, { channel: 'call' });
      expect(failure(response)).toEqual([409, 'CONTACT_UNAVAILABLE']);
      expect(response.json<ErrorResponse>().error.details).toEqual({ available: ['whatsapp'] });
      expect((await contact(buyer, id, { channel: 'chat' })).statusCode).toBe(400);
    });
  });

  it('leaves out the WhatsApp link when the seller only takes calls', async () => {
    const contactPrefs = { call: true, whatsapp: false, chat: false };
    await prisma.listing.update({ where: { id }, data: { contactPrefs } });
    expect(ContactSchema.parse((await contact(buyer, id)).json()).whatsappUrl).toBeNull();
  });

  it.each([
    ['new', 15, { createdAt: ago(1) }],
    ['low trust', 15, { trustScore: 39 }],
    ['established', 60, {}],
    ['pro', 200, { role: 'pro' }],
  ] as const)('stops a buyer (%s) after %d a day', async (_tier, limit, data) => {
    await prisma.user.update({ where: { id: buyer.id }, data });
    for (let done = 0; done < limit; done += 20) {
      // The general ceiling per minute, which no person reaches.
      await redis.del(...(await redis.keys('rl:api-write:*')), 'none');
      const batch = Array.from({ length: Math.min(20, limit - done) }, () => contact(buyer, id));
      for (const response of await Promise.all(batch)) expect(response.statusCode).toBe(200);
    }
    const refused = await contact(buyer, id);
    expect(failure(refused)).toEqual([429, 'RATE_LIMITED']);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(3600);
    expect(await logged()).toHaveLength(limit);
  });
});

describe('the page of a listing', () => {
  const detail = async (user: User | null, id: string) =>
    ListingDetailSchema.parse((await ok(call(user, 'GET', `/listings/${id}`), 200)).json());

  it('tells about the seller, and about you when you are signed in', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    const id = await list(seller);
    await list(seller);
    await list(seller, { status: 'sold', soldAt: new Date() });
    await list(seller, { expiresAt: ago(1) });
    expect(await detail(null, id)).toMatchObject({
      viewer: null,
      seller: { id: seller.id, badges: ['phone_verified'], activeListings: 2 },
    });
    expect((await detail(buyer, id)).viewer).toEqual({
      isFavorite: false,
      hasBlockedSeller: false,
    });
    await ok(call(buyer, 'POST', `/favorites/${id}`));
    await block(buyer, seller);
    expect((await detail(buyer, id)).viewer).toEqual({ isFavorite: true, hasBlockedSeller: true });
  });

  it('says when it is gone for good, but not when it is being reviewed', async () => {
    const id = await list(await signUp());
    const details = async (data: Prisma.ListingUpdateInput) => {
      await prisma.listing.update({ where: { id }, data });
      const response = await call(null, 'GET', `/listings/${id}`);
      expect(failure(response)).toEqual([404, 'NOT_FOUND']);
      return response.json<ErrorResponse>().error.details;
    };
    const gone = { gone: { category: 'furniture', city: 'mogadishu' } };
    expect(await details({ status: 'expired' })).toEqual(gone);
    expect(await details({ status: 'removed' })).toEqual(gone);
    expect(await details({ status: 'sold', soldAt: ago(8) })).toEqual(gone);
    expect(await details({ status: 'active', expiresAt: ago(1) })).toEqual(gone);
    expect(await details({ status: 'pending_review' })).toBeUndefined();
    expect(await details({ status: 'rejected' })).toBeUndefined();
    // Never online.
    expect(await details({ status: 'removed', publishedAt: null })).toBeUndefined();
  });

  it('counts each visitor once a day, and never the seller', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    const id = await list(seller);
    const { updatedAt } = await listingRow(id);
    const view = (user: User | null, headers: Record<string, string> = {}, listing = id) =>
      user
        ? ok(call(user, 'POST', `/listings/${listing}/view`))
        : ok(app.inject({ method: 'POST', url: `/v1/listings/${listing}/view`, headers }));
    await view(seller);
    await view(buyer);
    await view(buyer);
    const deviceId = randomUUID();
    await view(null, { 'x-device-id': deviceId });
    await view(null, { 'x-device-id': deviceId });
    await view(null);
    await view(null);
    expect(await listingRow(id)).toMatchObject({ viewCount: 3, updatedAt });
    expect(await prisma.listingView.findMany({ where: { listingId: id } })).toMatchObject([
      { count: 3 },
    ]);
    const sold = await list(seller, { status: 'sold', soldAt: new Date() });
    await view(buyer, {}, sold);
    expect((await listingRow(sold)).viewCount).toBe(0);
    await view(buyer, {}, randomUUID());
    expect(failure(await call(null, 'POST', '/listings/x/view'))).toEqual([
      400,
      'VALIDATION_FAILED',
    ]);
  });
});

describe('the page of a seller', () => {
  it('has the profile and what is online, page by page', async () => {
    const seller = await signUp();
    const ids = [await list(seller), await list(seller), await list(seller)].reverse();
    await list(seller, { status: 'pending_review' });
    const profile = await ok(call(null, 'GET', `/users/${seller.id}`), 200);
    expect(PublicProfileSchema.parse(profile.json())).toMatchObject({
      id: seller.id,
      badges: ['phone_verified'],
      activeListings: 3,
    });
    // Nothing else, above all no number.
    expect(profile.body).not.toContain(seller.phone.slice(-7));
    const page = async (query: string) =>
      SellerListingsSchema.parse(
        (await ok(call(null, 'GET', `/users/${seller.id}/listings?${query}`), 200)).json(),
      );
    const first = await page('limit=2&locale=en');
    expect(first.listings.map(({ id }) => id)).toEqual(ids.slice(0, 2));
    expect(first.listings[0]?.city).toBe('Mogadishu');
    const second = await page(`limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(second.listings.map(({ id }) => id)).toEqual(ids.slice(2));
    expect(second.nextCursor).toBeNull();
  });

  it('does not exist for people whom the seller blocked, nor for banned sellers', async () => {
    const [seller, blocked] = [await signUp(), await signUp()];
    const paths = [`/users/${seller.id}`, `/users/${seller.id}/listings`];
    await block(seller, blocked);
    for (const path of paths) {
      expect(failure(await call(blocked, 'GET', path))).toEqual([404, 'NOT_FOUND']);
      await ok(call(null, 'GET', path), 200);
    }
    await prisma.user.update({ where: { id: seller.id }, data: { status: 'banned' } });
    for (const path of paths) {
      expect(failure(await call(null, 'GET', path))).toEqual([404, 'NOT_FOUND']);
    }
    expect(failure(await call(null, 'GET', '/users/x'))).toEqual([400, 'VALIDATION_FAILED']);
    expect(failure(await call(null, 'GET', `${paths[1] ?? ''}?cursor=x`))).toEqual([
      400,
      'VALIDATION_FAILED',
    ]);
  });
});

describe('blocks', () => {
  it('hides the listings of the blocker in search, detail and favorites', async () => {
    const [seller, other, blocked] = [await signUp(), await signUp(), await signUp()];
    const word = `zebra${randomBytes(4).toString('hex')}`;
    const [hidden, visible] = [
      await list(seller, { title: `Lamp ${word}` }),
      await list(other, { title: `Lamp ${word}` }),
    ];
    await ok(call(blocked, 'POST', `/favorites/${hidden}`));
    await indexed(hidden, `q=${word}`);
    await indexed(visible, `q=${word}`);
    expect((await found(blocked, `q=${word}`)).sort()).toEqual([hidden, visible].sort());

    await block(seller, blocked);
    await block(seller, blocked); // safe to repeat
    for (const query of [`q=${word}`, `q=${word}&sort=newest`, `q=${word}&sort=price_asc`]) {
      const { page } = await search(blocked, query);
      expect(page.degraded).toBe(false);
      expect(
        page.listings.map((l) => l.id),
        query,
      ).toEqual([visible]);
      expect(await found(blocked, query, degradedApp), query).toEqual([visible]);
    }
    const { page, response } = await search(blocked, `q=${word}&facets=1`);
    expect(page.total).toBe(1);
    expect(page.facets?.cities).toEqual([{ value: place.cityId, count: 1 }]);
    // Such an answer must not end up in a shared cache.
    expect(response.headers['cache-control']).toBe('private, no-cache');
    expect(response.headers.vary).toContain('Authorization');

    const detail = (user: User | null) => call(user, 'GET', `/listings/${hidden}`);
    expect(failure(await detail(blocked))).toEqual([404, 'NOT_FOUND']);
    const favorites = async () =>
      FavoritesPageSchema.parse((await call(blocked, 'GET', '/me/favorites')).json()).listings;
    expect(await favorites()).toEqual([]);
    expect(failure(await call(blocked, 'POST', `/favorites/${hidden}`))).toEqual([
      404,
      'NOT_FOUND',
    ]);

    // Nobody else notices, and the seller still sees the other person.
    expect(await found(null, `q=${word}`)).toHaveLength(2);
    expect(await found(other, `q=${word}`)).toHaveLength(2);
    expect((await detail(null)).statusCode).toBe(200);
    expect((await detail(seller)).statusCode).toBe(200);
    const theirs = await list(blocked);
    expect((await call(seller, 'GET', `/listings/${theirs}`)).statusCode).toBe(200);

    await ok(call(seller, 'DELETE', `/blocks/${blocked.id}`));
    await ok(call(seller, 'DELETE', `/blocks/${blocked.id}`));
    expect(await found(blocked, `q=${word}`)).toHaveLength(2);
    expect((await detail(blocked)).statusCode).toBe(200);
    expect(await favorites()).toHaveLength(1);
  });

  it('refuses yourself and people who do not exist', async () => {
    const user = await signUp();
    const post = async (id: string) => failure(await call(user, 'POST', `/blocks/${id}`));
    expect(await post(user.id)).toEqual([403, 'SELF_ACTION_NOT_ALLOWED']);
    expect(await post(randomUUID())).toEqual([404, 'NOT_FOUND']);
  });

  it('rebuilds a search index from before blocks, which could not hide anybody', async () => {
    const [seller, blocked] = [await signUp(), await signUp()];
    const word = `okapi${randomBytes(4).toString('hex')}`;
    const id = await list(seller, { title: `Lamp ${word}` });
    await indexed(id, `q=${word}`);
    await block(seller, blocked);
    const index = new Meilisearch({ host: config.meili.host, apiKey: config.meili.apiKey }).index(
      config.meili.listingsIndex,
    );
    const document = await index.getDocument<{ seller_id?: string }>(id);
    delete document.seller_id;
    await index.addDocuments([document]).waitTask();
    const { filterableAttributes } = await index.getSettings();
    await index
      .updateSettings({
        filterableAttributes: (filterableAttributes ?? []).filter((field) => field !== 'seller_id'),
      })
      .waitTask();
    // Until then the database answers, so nothing leaks.
    const { page } = await search(blocked, `q=${word}`);
    expect([page.degraded, page.listings]).toEqual([true, []]);

    // A worker that has just started, with the new version.
    const indexer = worker.get(ListingIndexer);
    Object.assign(indexer, { settingsApplied: false });
    await indexer.ensure();
    await expect
      .poll(async () => (await search(blocked, `q=${word}`)).page.degraded, { timeout: 10_000 })
      .toBe(false);
    expect(await found(blocked, `q=${word}`)).toEqual([]);
    expect(await found(null, `q=${word}`)).toEqual([id]);
  });
});

describe('reports', () => {
  const openCase = (targetId: string) =>
    prisma.moderationCase.findMany({ where: { targetId, decidedAt: null } });

  it('opens one case per target and one report per person', async () => {
    const [seller, a, b] = [await signUp(), await signUp(), await signUp()];
    const id = await list(seller);
    const responses = await Promise.all([
      report(a, id, { reason: 'sold', details: ' Told me it is gone ' }),
      report(a, id, { reason: 'other' }),
      report(b, id, { reason: 'prohibited' }),
    ]);
    const reports = responses.map((r) => ReportSchema.parse(r.json()));
    expect(responses.map((r) => r.statusCode)).toEqual([201, 201, 201]);
    expect(reports[0]?.id).toBe(reports[1]?.id);
    expect(await prisma.report.count({ where: { targetId: id } })).toBe(2);
    const cases = await openCase(id);
    expect(cases).toMatchObject([{ source: 'report', targetType: 'listing', priority: 75 }]);
    expect((cases[0]?.details as { reports: { prohibited: number } }).reports.prohibited).toBe(1);

    // Decided: the reporter sees it and may report again.
    await prisma.report.updateMany({
      where: { targetId: id },
      data: { status: 'dismissed', handledAt: new Date() },
    });
    const mine = async (query = '') =>
      ReportPageSchema.parse((await call(a, 'GET', `/me/reports${query}`)).json());
    expect((await mine()).reports).toMatchObject([{ targetId: id, status: 'dismissed' }]);
    await ok(report(a, id), 201);
    const first = await mine('?limit=1');
    expect(first.reports).toMatchObject([{ status: 'open', reason: 'scam' }]);
    const second = await mine(`?limit=1&cursor=${first.nextCursor ?? ''}`);
    expect([second.reports[0]?.status, second.nextCursor]).toEqual(['dismissed', null]);
  });

  it('keeps what the automatic checks found', async () => {
    const [seller, a] = [await signUp(), await signUp()];
    const id = await list(seller);
    await prisma.moderationCase.create({
      data: {
        targetType: 'listing',
        targetId: id,
        source: 'keyword',
        priority: 60,
        details: { terms: ['x'] },
      },
    });
    await ok(report(a, id, { reason: 'sold' }), 201);
    expect(await openCase(id)).toMatchObject([
      { source: 'report', priority: 60, details: { terms: ['x'], reports: { sold: 1 } } },
    ]);
  });

  it('hides a listing after reports by three trusted people', async () => {
    const seller = await signUp();
    const word = `quokka${randomBytes(4).toString('hex')}`;
    const id = await list(seller, { title: `Lamp ${word}` });
    await indexed(id, `q=${word}`);
    const status = async () => (await listingRow(id)).status;

    const doubtful = await signUp();
    await prisma.user.update({ where: { id: doubtful.id }, data: { trustScore: 49 } });
    const people = [await signUp(), await signUp()];
    // The second account of the first person.
    const twin = await signUp({ deviceId: people[0]?.deviceId ?? '' });
    for (const user of [doubtful, ...people, twin]) await ok(report(user, id), 201);
    expect(await status()).toBe('active');

    const third = await signUp();
    await prisma.user.update({ where: { id: third.id }, data: { trustScore: 50 } });
    await ok(report(third, id), 201);
    expect(await listingRow(id)).toMatchObject({
      status: 'pending_review',
      statusReason: 'reported',
    });
    expect(await openCase(id)).toMatchObject([
      { priority: 90, details: { reports: { scam: 5 }, autoHidden: true } },
    ]);
    const [last] = await prisma.listingStatusHistory.findMany({
      where: { listingId: id },
      orderBy: { id: 'desc' },
    });
    expect(last).toMatchObject({ fromStatus: 'active', actorId: null, reason: 'reported' });
    expect(failure(await contact(third, id))).toEqual([404, 'NOT_FOUND']);
    await expect.poll(() => found(null, `q=${word}`), { timeout: 15_000 }).toEqual([]);

    // Approved again: the old reports are closed, so one new report does not hide it.
    await prisma.report.updateMany({ where: { targetId: id }, data: { status: 'dismissed' } });
    await prisma.listing.update({ where: { id }, data: { status: 'active' } });
    await ok(report(third, id), 201);
    expect(await status()).toBe('active');
  });

  it('counts right when all three arrive at once', async () => {
    const seller = await signUp();
    const id = await list(seller);
    const people = [await signUp(), await signUp(), await signUp()];
    await Promise.all(people.map((user) => ok(report(user, id), 201)));
    expect((await listingRow(id)).status).toBe('pending_review');
    expect(await openCase(id)).toHaveLength(1);
  });

  it('takes users as targets, but not yourself, drafts or unknown things', async () => {
    const [user, other] = [await signUp(), await signUp()];
    const person = { targetType: 'user' };
    await ok(report(user, other.id, person), 201);
    expect(await openCase(other.id)).toMatchObject([{ targetType: 'user' }]);
    expect(failure(await report(user, user.id, person))).toEqual([403, 'SELF_ACTION_NOT_ALLOWED']);
    expect(failure(await report(user, await list(user)))).toEqual([403, 'SELF_ACTION_NOT_ALLOWED']);
    const draft = await list(other, { status: 'draft', publishedAt: null });
    expect(failure(await report(user, draft))).toEqual([404, 'NOT_FOUND']);
    expect(failure(await report(user, randomUUID()))).toEqual([404, 'NOT_FOUND']);
    expect(failure(await report(user, randomUUID(), person))).toEqual([404, 'NOT_FOUND']);
    expect((await report(user, other.id, { targetType: 'message' })).statusCode).toBe(400);
  });

  it('stops after the daily limit', async () => {
    const [user, seller] = [await signUp({ ageDays: 1 }), await signUp()];
    const id = await list(seller);
    for (let i = 0; i < 10; i++) await ok(report(user, id), 201);
    expect(failure(await report(user, id))).toEqual([429, 'RATE_LIMITED']);
  });
});

describe('trust score', () => {
  it('changes with every event, keeps a history, and forgets what is undone', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    expect(await scoreOf(seller)).toBe(55);

    // Sold without anybody asking for the number: no points.
    const quiet = await list(seller);
    await ok(call(seller, 'POST', `/listings/${quiet}/mark-sold`), 200);
    expect(await scoreOf(seller)).toBe(55);
    const id = await list(seller);
    await ok(contact(buyer, id), 200);
    await ok(call(seller, 'POST', `/listings/${id}/mark-sold`), 200);
    expect(await scoreOf(seller)).toBe(57);

    await block(buyer, seller);
    await block(buyer, seller);
    expect(await scoreOf(seller)).toBe(54);
    await ok(call(buyer, 'DELETE', `/blocks/${seller.id}`));
    expect(await scoreOf(seller)).toBe(57);

    const rejected = await list(seller, { status: 'pending_review' });
    const move = (from: ListingStatus, to: ListingStatus) =>
      prisma.$transaction((tx) =>
        events.statusChanged(tx, [{ listingId: rejected, from, to, actorId: null }]),
      );
    await move('pending_review', 'rejected');
    expect(await scoreOf(seller)).toBe(52);
    await move('rejected', 'active');
    expect(await scoreOf(seller)).toBe(57);

    // Two reports about the same listing, decided together: once.
    for (const user of [buyer, await signUp()]) await ok(report(user, rejected), 201);
    await prisma.report.updateMany({
      where: { targetId: rejected },
      data: { status: 'actioned', handledAt: new Date() },
    });
    const uphold = () =>
      prisma.$transaction((tx) => trust.recalculate(tx, seller.id, 'report_upheld'));
    expect(await uphold()).toBe(42);
    expect(await uphold()).toBe(42);

    expect(await trustLog(seller)).toEqual([
      '50>55 phone_verified',
      '55>57 listing_sold',
      '57>54 block_received',
      '54>57 block_removed',
      '57>52 listing_rejected',
      '52>57 rejection_lifted',
      '57>42 report_upheld',
    ]);
  });

  it('sends the listings of a seller who lost trust to review, and lowers the limits', async () => {
    const seller = await signUp();
    const create = async () => {
      const media = await prisma.media.create({
        data: {
          ownerId: seller.id,
          kind: 'listing',
          status: 'ready',
          storageKeyOriginal: `t/${randomUUID()}`,
          phash: randomBytes(8).toString('hex'),
          variants: Object.fromEntries(
            VARIANT_NAMES.map((name) => [name, { key: 'x', w: 1, h: 1, bytes: 1 }]),
          ),
        },
      });
      const created = await app.inject({
        method: 'POST',
        url: '/v1/listings',
        headers: {
          authorization: `Bearer ${seller.token}`,
          'x-device-id': seller.deviceId,
          'idempotency-key': randomUUID(),
        },
        payload: {
          categoryId: categories.get('furniture'),
          title: `Wardrobe ${randomBytes(4).toString('hex')}`,
          description: 'Three doors, one mirror, no scratches.',
          priceMinor: 9_000,
          condition: 'good',
          ...place,
          mediaIds: [media.id],
        },
      });
      const { id } = ListingSchema.parse(created.json());
      return ListingSchema.parse((await call(seller, 'POST', `/listings/${id}/publish`)).json());
    };
    expect((await create()).status).toBe('active');
    for (let i = 0; i < 4; i++) {
      const id = await list(seller, { status: 'pending_review' });
      await prisma.$transaction((tx) =>
        events.statusChanged(tx, [
          { listingId: id, from: 'pending_review', to: 'rejected', actorId: null },
        ]),
      );
    }
    expect(await scoreOf(seller)).toBe(35);
    expect((await create()).status).toBe('pending_review');
    const other = await list(await signUp());
    expect((await contact(seller, other)).headers['ratelimit-limit']).toBe('15');
  });

  it('gives points for account age once a day', async () => {
    const [old, young] = [await signUp({ ageDays: 100 }), await signUp({ ageDays: 29 })];
    const checked = (user: User, days: number) =>
      prisma.user.update({ where: { id: user.id }, data: { trustCheckedAt: ago(days) } });
    await checked(old, 50);
    await checked(young, 1);
    await trust.recalculateByAge();
    expect([await scoreOf(old), await scoreOf(young)]).toEqual([65, 55]);
    expect(await trustLog(old)).toEqual(['50>55 phone_verified', '55>65 account_age']);
    // Nothing is due any more.
    expect(await trust.recalculateByAge()).toBe(0);
    await trust.recalculateByAge(ago(-1.5));
    expect(await scoreOf(young)).toBe(60);
  });
});

describe('devices', () => {
  it('flags a device with more than three accounts, deleted ones included', async () => {
    const deviceId = randomUUID();
    const rows = () => prisma.deviceFingerprint.findMany({ where: { deviceId } });
    const users = [];
    for (let i = 0; i < 3; i++) users.push(await signUp({ deviceId }));
    // The same account again is not a new one.
    await signUp({ deviceId, phone: users[2]?.phone ?? '' });
    expect((await rows()).map((r) => r.riskFlags)).toEqual([[], [], []]);
    await ok(call(users[0] ?? null, 'DELETE', '/me'));
    await signUp({ deviceId });
    const after = await rows();
    expect(after.map((r) => r.riskFlags)).toEqual(Array(4).fill(['many_accounts']));
    expect(after.filter((r) => r.userId === null)).toHaveLength(1);
  });
});
