// Listings end to end against a throwaway Postgres database and Redis database index 8 (flushed).
// Photos are inserted as finished uploads; the upload pipeline has its own test.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  LEGAL_VERSIONS,
  ListingPageSchema,
  ListingSchema,
  OtpVerifyResponseSchema,
  VARIANT_NAMES,
} from '@celis/contracts';
import type { ErrorResponse, Listing } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { ListingEventsService, ListingExpiryService } from '../src/modules/listings/index.js';
import { WorkerModule } from '../src/worker.module.js';

import { makeStaff } from './support/staff.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { PrismaClient, UserStatus } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/infra/prisma/prisma.service.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

let app: NestFastifyApplication;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let expiry: ListingExpiryService;
let mogadishu: { id: string; districtId: string };
let hargeisa: { id: string; districtId: string };
const categories = new Map<string, string>();

interface User {
  id: string;
  token: string;
  deviceId: string;
}

const call = (
  user: User | null,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
  headers: Record<string, string> = {},
) =>
  app.inject({
    method,
    url: `/v1${path}`,
    headers: {
      ...(user ? { authorization: `Bearer ${user.token}`, 'x-device-id': user.deviceId } : {}),
      ...headers,
    },
    ...(payload ? { payload } : {}),
  });

type Response = Awaited<ReturnType<typeof call>>;
const errorOf = (response: Response) => response.json<ErrorResponse>().error;
const listingOf = (response: Response): Listing => {
  expect(response.statusCode, response.body).toBeLessThan(300);
  return ListingSchema.parse(response.json());
};
/** Fields named in a VALIDATION_FAILED error. */
const badFields = (response: Response) => {
  expect(errorOf(response).code, response.body).toBe('VALIDATION_FAILED');
  return (errorOf(response).details as { path: string }[]).map((detail) => detail.path);
};

type Tier = 'new' | 'established' | 'pro';

async function signUp(tier: Tier = 'established', deviceId: string = randomUUID()): Promise<User> {
  const phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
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
  await prisma.user.update({
    where: { id: body.user.id },
    data: {
      ...(tier === 'new' ? {} : { createdAt: ago(30) }),
      ...(tier === 'pro' ? { role: 'pro' } : {}),
    },
  });
  return { id: body.user.id, token: body.accessToken, deviceId };
}

/** 32 of 64 bits set, like the hash of a real photo. */
const randomHash = () => {
  const half = randomBytes(4);
  return Buffer.concat([half, Buffer.from(half.map((byte) => ~byte & 0xff))]).toString('hex');
};

async function photo(
  user: User,
  phash = randomHash(),
  over: { status?: 'ready' | 'processing'; kind?: 'listing' | 'avatar' } = {},
): Promise<string> {
  const key = randomUUID();
  const variant = { key: `${key}/x.webp`, w: 100, h: 100, bytes: 1000 };
  const media = await prisma.media.create({
    data: {
      ownerId: user.id,
      kind: 'listing',
      status: 'ready',
      storageKeyOriginal: `t/${key}`,
      phash,
      blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
      variants: Object.fromEntries(VARIANT_NAMES.map((name) => [name, variant])),
      ...over,
    },
  });
  return media.id;
}

const category = (slug: string): string => {
  const id = categories.get(slug);
  if (id === undefined) throw new Error(`no category ${slug}`);
  return id;
};

let counter = 0;
/** A valid listing that differs from every other one. */
const draft = (over: object = {}) => ({
  categoryId: category('furniture'),
  title: `Wooden table model ${String(++counter)} ${randomBytes(3).toString('hex')}`,
  description: 'Solid wood, used for two years, a few scratches.',
  priceMinor: 4_000,
  condition: 'good',
  cityId: mogadishu.id,
  districtId: mogadishu.districtId,
  ...over,
});

const post = (user: User, body: object, key: string = randomUUID()) =>
  call(user, 'POST', '/listings', body, { 'idempotency-key': key });

const create = async (user: User, over: object = {}): Promise<Listing> =>
  listingOf(await post(user, draft({ mediaIds: [await photo(user)], ...over })));

const act = (user: User, id: string, action: string) =>
  call(user, 'POST', `/listings/${id}/${action}`);

const publish = async (user: User, over: object = {}): Promise<Listing> =>
  listingOf(await act(user, (await create(user, over)).id, 'publish'));

/** Online listing, whatever the seller's tier. */
async function active(user: User, over: object = {}): Promise<Listing> {
  const listing = await publish(user, over);
  expect(listing.status).toBe('active');
  return listing;
}

const row = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id } });
const history = async (id: string) =>
  (
    await prisma.listingStatusHistory.findMany({ where: { listingId: id }, orderBy: { id: 'asc' } })
  ).map((h) => `${h.fromStatus ?? ''}>${h.toStatus}${h.reason === null ? '' : `:${h.reason}`}`);
const events = async (id: string) =>
  (
    await prisma.outbox.findMany({
      where: { aggregateId: id, aggregate: 'listing' },
      orderBy: { id: 'asc' },
    })
  ).map((e) => e.event);
const openCase = (id: string) =>
  prisma.moderationCase.findFirst({ where: { targetId: id, decidedAt: null } });

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_listings' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  for (const { id, slug } of await prisma.category.findMany()) categories.set(slug, id);
  const place = async (slug: string) => {
    const city = await prisma.city.findUniqueOrThrow({
      where: { slug },
      include: { districts: { take: 1 } },
    });
    return { id: city.id, districtId: city.districts[0]?.id ?? '' };
  };
  [mogadishu, hargeisa] = await Promise.all([place('mogadishu'), place('hargeisa')]);

  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/8';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    SMS_CONSOLE_ENABLED: 'true',
  });
  app = await createTestApp(config);
  expiry = new ListingExpiryService(
    prisma as unknown as PrismaService,
    app.get(ListingEventsService),
  );
});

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

describe('drafts', () => {
  it('creates a draft with everything in the response', async () => {
    const seller = await signUp();
    const [first, second] = [await photo(seller), await photo(seller)];
    const listing = listingOf(
      await post(
        seller,
        draft({
          categoryId: category('smartphones'),
          title: 'Samsung Galaxy A15 128GB',
          attributes: { brand: 'samsung', model: 'A15', storage_gb: '128' },
          landmarkText: 'near Bakaara market',
          mediaIds: [second, first],
        }),
      ),
    );
    expect(listing).toMatchObject({
      status: 'draft',
      priceMinor: 4_000,
      currency: 'USD',
      category: { slug: 'smartphones' },
      city: { slug: 'mogadishu' },
      attributes: { brand: 'samsung', model: 'A15', storage_gb: '128' },
      contactPrefs: { call: true, whatsapp: true, chat: false },
      seller: { id: seller.id },
      publishedAt: null,
      owner: { renewalsLeft: 3, contactInfoRemoved: false, expiresAt: null },
    });
    expect(listing.photos.map((p) => p.mediaId)).toEqual([second, first]);
    expect(await history(listing.id)).toEqual(['>draft']);
    expect(await events(listing.id)).toEqual(['listing.created']);
  });

  it('needs an idempotency key and returns the same draft for the same key', async () => {
    const seller = await signUp();
    const missing = await call(seller, 'POST', '/listings', draft());
    expect([missing.statusCode, errorOf(missing).code]).toEqual([400, 'IDEMPOTENCY_KEY_REQUIRED']);

    const [body, key] = [draft(), randomUUID()];
    const responses = await Promise.all([
      post(seller, body, key),
      post(seller, body, key),
      post(seller, body, key),
    ]);
    const ids = new Set(responses.map((response) => listingOf(response).id));
    expect(ids.size).toBe(1);
    expect(listingOf(await post(seller, body, key)).id).toBe([...ids][0]);
    expect(await prisma.listing.count({ where: { sellerId: seller.id } })).toBe(1);

    const other = await post(seller, draft(), key);
    expect([other.statusCode, errorOf(other).code]).toEqual([409, 'IDEMPOTENCY_KEY_REUSED']);
    // Keys are per user.
    expect(listingOf(await post(await signUp(), body, key)).id).not.toBe([...ids][0]);
  });

  it('refuses bad titles, descriptions, prices, conditions and contact options', async () => {
    const seller = await signUp();
    const fields = async (over: object) => badFields(await post(seller, draft(over)));
    expect(await fields({ title: 'Too short' })).toEqual(['title']);
    expect(await fields({ title: 'x'.repeat(71) })).toEqual(['title']);
    expect(await fields({ title: 'VERY NICE TABLE' })).toEqual(['title']);
    expect(await fields({ title: 'Nice table 0612345678' })).toEqual(['title']);
    expect(await fields({ description: 'too short' })).toEqual(['description']);
    expect(await fields({ description: 'x'.repeat(4001) })).toEqual(['description']);
    expect(await fields({ priceMinor: undefined })).toEqual(['priceMinor']);
    expect(await fields({ priceMinor: 0 })).toEqual(['priceMinor']);
    expect(await fields({ condition: 'broken' })).toEqual(['condition']);
    expect(await fields({ contactPrefs: { call: false, whatsapp: false } })).toEqual([
      'contactPrefs',
    ]);
    expect(await fields({ contactPrefs: { call: true, whatsapp: true, chat: true } })).toEqual([
      'contactPrefs.chat',
    ]);
    expect(listingOf(await post(seller, draft({ priceMinor: 0, isFree: true }))).isFree).toBe(true);
  });

  it('checks category, attributes, price bounds and place', async () => {
    const seller = await signUp();
    const fields = async (over: object) => badFields(await post(seller, draft(over)));
    expect(await fields({ categoryId: category('mobile-phones') })).toEqual(['categoryId']);
    expect(await fields({ categoryId: randomUUID() })).toEqual(['categoryId']);
    expect(await fields({ categoryId: category('books') })).toEqual(['attributes.title']);
    expect(await fields({ attributes: { nonsense: 1 } })).toEqual(['attributes.nonsense']);
    expect(await fields({ districtId: hargeisa.districtId })).toEqual(['districtId']);
    expect(await fields({ cityId: hargeisa.id, districtId: hargeisa.districtId })).toEqual([
      'cityId',
    ]);

    await prisma.category.update({
      where: { slug: 'kitchen' },
      data: { maxPriceMinor: 50_000n },
    });
    const kitchen = { categoryId: category('kitchen') };
    expect(await fields({ ...kitchen, priceMinor: 50_001 })).toEqual(['priceMinor']);
    listingOf(await post(seller, draft({ ...kitchen, priceMinor: 50_000 })));
  });

  it('accepts only own, processed listing photos, at most 10', async () => {
    const [seller, other] = [await signUp(), await signUp()];
    const mediaIds = [
      await photo(seller),
      await photo(other),
      await photo(seller, randomHash(), { status: 'processing' }),
      await photo(seller, randomHash(), { kind: 'avatar' }),
      randomUUID(),
    ];
    expect(badFields(await post(seller, draft({ mediaIds })))).toEqual([
      'mediaIds.1',
      'mediaIds.2',
      'mediaIds.3',
      'mediaIds.4',
    ]);
    const eleven = await Promise.all(Array.from({ length: 11 }, () => photo(seller)));
    expect(badFields(await post(seller, draft({ mediaIds: eleven })))).toEqual(['mediaIds']);
    expect((await create(seller, { mediaIds: eleven.slice(0, 10) })).photos).toHaveLength(10);
  });

  it('strips phone numbers, links and emails, and remembers it', async () => {
    const seller = await signUp();
    const listing = await create(seller, {
      description:
        'Solid wood table. Call 061 234 5678 or wa.me/252612345678 or me@example.com, see https://x.com/a',
    });
    expect(listing.description).toBe('Solid wood table. Call or or , see');
    expect(listing.owner?.contactInfoRemoved).toBe(true);
  });
});

describe('publishing', () => {
  it('puts a clean listing of a trusted seller online for the category’s duration', async () => {
    const seller = await signUp();
    await prisma.category.update({ where: { slug: 'office' }, data: { listingTtlDays: 14 } });
    for (const [slug, days] of [
      ['furniture', 30],
      ['office', 14],
    ] as const) {
      const listing = await active(seller, { categoryId: category(slug) });
      const { publishedAt, expiresAt } = await row(listing.id);
      expect((Number(expiresAt) - Number(publishedAt)) / DAY).toBe(days);
      expect(Math.abs(Number(publishedAt) - Date.now())).toBeLessThan(10_000);
      expect(await history(listing.id)).toEqual(['>draft', 'draft>active']);
      expect(await events(listing.id)).toEqual(['listing.created', 'listing.active']);
      expect(await openCase(listing.id)).toBeNull();
    }
  });

  it('answers in under a second and can be repeated', async () => {
    const seller = await signUp();
    const listing = await create(seller);
    const started = performance.now();
    listingOf(await act(seller, listing.id, 'publish'));
    expect(performance.now() - started).toBeLessThan(1000);
    expect(listingOf(await act(seller, listing.id, 'publish')).status).toBe('active');
    expect(await history(listing.id)).toHaveLength(2);
  });

  it('needs a photo', async () => {
    const seller = await signUp();
    const listing = await create(seller, { mediaIds: [] });
    expect(badFields(await act(seller, listing.id, 'publish'))).toEqual(['mediaIds']);
    expect((await row(listing.id)).status).toBe('draft');
  });

  it('needs at least one photo that is not a stock picture', async () => {
    const seller = await signUp();
    const stock = randomHash();
    await prisma.stockImage.create({ data: { phash: stock } });
    const [fake, real] = [await photo(seller, stock), await photo(seller)];
    const onlyStock = await create(seller, { mediaIds: [fake] });
    expect(badFields(await act(seller, onlyStock.id, 'publish'))).toEqual(['mediaIds']);
    await active(seller, { mediaIds: [fake, real] });
  });

  it('reviews new sellers', async () => {
    const seller = await signUp('new');
    const listing = await publish(seller);
    expect(listing).toMatchObject({ status: 'pending_review', publishedAt: null });
    expect(await openCase(listing.id)).toMatchObject({
      targetType: 'listing',
      source: 'new_user',
      details: { reasons: ['new_seller'] },
    });
    expect(await history(listing.id)).toEqual(['>draft', 'draft>pending_review:new_seller']);
    expect((await call(null, 'GET', `/listings/${listing.id}`)).statusCode).toBe(404);
  });

  it('reviews restricted categories, expensive phones only above the threshold', async () => {
    const seller = await signUp();
    const phone = (priceMinor: number, model: string) => ({
      categoryId: category('smartphones'),
      attributes: { brand: 'samsung', model, storage_gb: '128' },
      priceMinor,
    });
    await active(seller, phone(29_999, 'A15'));
    expect((await publish(seller, phone(30_000, 'S24'))).status).toBe('pending_review');
    const cosmetics = await publish(seller, {
      categoryId: category('personal-care-cosmetics'),
      attributes: { sealed: true },
    });
    expect(cosmetics.status).toBe('pending_review');
    expect((await openCase(cosmetics.id))?.details).toMatchObject({
      reasons: ['restricted_category'],
    });
  });

  it('rejects blocked terms and reviews suspicious ones, in every field and language', async () => {
    const seller = await signUp('pro');
    for (const over of [
      { title: 'Old rifle in good state' },
      { description: 'سلاح للبيع في حالة جيدة جدا هنا' },
      { landmarkText: 'where they sell khat' },
    ]) {
      const listing = await publish(seller, over);
      expect(listing).toMatchObject({
        status: 'rejected',
        owner: { rejectionReason: 'prohibited_item' },
      });
      expect(await openCase(listing.id)).toBeNull();
      expect(await history(listing.id)).toContain('draft>rejected:prohibited_item');
    }
    const quran = await publish(seller, { title: 'Quraan qurux badan oo cusub' });
    expect(quran.status).toBe('pending_review');
    expect(await openCase(quran.id)).toMatchObject({
      source: 'keyword',
      details: { reasons: ['suspicious_term'], terms: ['quraan'] },
    });
  });

  it('reviews listings that had contact details in the text', async () => {
    const listing = await publish(await signUp(), {
      description: 'Solid wood table, call 0612345678 to see it.',
    });
    expect(listing.status).toBe('pending_review');
    expect((await openCase(listing.id))?.details).toMatchObject({ reasons: ['contact_info'] });
  });

  it('needs a verified phone number and an unrestricted account', async () => {
    const seller = await signUp();
    const listing = await create(seller);
    const setStatus = (status: UserStatus) =>
      prisma.user.update({ where: { id: seller.id }, data: { status } });
    await setStatus('limited');
    expect(errorOf(await act(seller, listing.id, 'publish')).code).toBe('POSTING_RESTRICTED');
    await setStatus('active');
    await prisma.userIdentity.updateMany({
      where: { userId: seller.id },
      data: { verifiedAt: null },
    });
    expect(errorOf(await act(seller, listing.id, 'publish')).code).toBe('PHONE_REQUIRED');
  });
});

describe('duplicates', () => {
  it('blocks the same listing of the same seller while one is online', async () => {
    const seller = await signUp();
    const first = await active(seller, { title: 'Office chair, black leather' });
    const second = await create(seller, {
      title: 'black LEATHER office chair',
      priceMinor: 4_010,
    });
    const response = await act(seller, second.id, 'publish');
    expect([response.statusCode, errorOf(response)]).toEqual([
      409,
      expect.objectContaining({
        code: 'DUPLICATE_LISTING',
        message: 'You already have this listing — renew it instead',
        details: { existingListingId: first.id, match: 'content' },
      }),
    ]);
    await act(seller, first.id, 'mark-sold');
    expect(listingOf(await act(seller, second.id, 'publish')).status).toBe('active');
    // The same words from somebody else are fine.
    await active(await signUp(), { title: 'Office chair, black leather' });
  });

  it('publishes only one of two equal drafts sent at the same time', async () => {
    const seller = await signUp();
    const same = { title: 'Two identical bed frames' };
    const drafts = [await create(seller, same), await create(seller, same)];
    const codes = await Promise.all(
      drafts.map(async ({ id }) => (await act(seller, id, 'publish')).statusCode),
    );
    expect(codes.sort()).toEqual([200, 409]);
  });

  /** Flips the lowest `bits` bits. */
  const similar = (hash: string, bits: number) =>
    (BigInt(`0x${hash}`) ^ ((1n << BigInt(bits)) - 1n)).toString(16).padStart(16, '0');

  it('blocks photos within 6 bits of the seller’s own online listings', async () => {
    const seller = await signUp();
    const hash = randomHash();
    const first = await active(seller, { mediaIds: [await photo(seller, hash)] });
    const near = await create(seller, {
      mediaIds: [await photo(seller), await photo(seller, similar(hash, 6))],
    });
    expect(errorOf(await act(seller, near.id, 'publish'))).toMatchObject({
      code: 'DUPLICATE_LISTING',
      details: { existingListingId: first.id, match: 'photo' },
    });
    await active(seller, { mediaIds: [await photo(seller, similar(hash, 7))] });
  });

  it('reviews photos copied from another seller', async () => {
    const [victim, thief] = [await signUp(), await signUp()];
    const hash = randomHash();
    const original = await active(victim, { mediaIds: [await photo(victim, hash)] });
    const copy = await publish(thief, { mediaIds: [await photo(thief, similar(hash, 6))] });
    expect(copy.status).toBe('pending_review');
    expect(await openCase(copy.id)).toMatchObject({
      source: 'auto',
      details: { reasons: ['copied_photo'], copiedFrom: [original.id], linkedAccounts: [] },
    });
    const hash2 = randomHash();
    await active(victim, { mediaIds: [await photo(victim, hash2)] });
    await active(thief, { mediaIds: [await photo(thief, similar(hash2, 7))] });
  });

  it('does not compare photos of plain surfaces', async () => {
    const [a, b] = [await signUp(), await signUp()];
    await active(a, { mediaIds: [await photo(a, '8000000000000000')] });
    await active(b, { mediaIds: [await photo(b, '8000000000000000')] });
  });

  it('links accounts on one device that post the same thing', async () => {
    const first = await signUp();
    const second = await signUp('established', first.deviceId);
    const title = 'Generator Honda 5kW petrol';
    await active(first, { title });
    const copy = await publish(second, { title });
    expect(copy.status).toBe('pending_review');
    expect((await openCase(copy.id))?.details).toMatchObject({
      reasons: ['linked_account'],
      linkedAccounts: [first.id],
    });
    // Sharing a phone is normal: other things go online.
    await active(second);
  });
});

describe('limits (§4.4)', () => {
  it.each([
    ['new', 3],
    ['established', 10],
  ] as const)('lets a %s seller publish %i times a day', async (tier, limit) => {
    const seller = await signUp(tier);
    for (let i = 0; i < limit; i++) await publish(seller);
    const extra = await create(seller);
    const response = await act(seller, extra.id, 'publish');
    expect([response.statusCode, errorOf(response).code]).toEqual([429, 'RATE_LIMITED']);
    expect(response.headers['retry-after']).toBeDefined();
    expect((await row(extra.id)).status).toBe('draft');
  });

  it('does not count attempts that fail a check', async () => {
    const seller = await signUp('new');
    const bad = await create(seller, { mediaIds: [] });
    for (let i = 0; i < 4; i++) {
      expect((await act(seller, bad.id, 'publish')).statusCode).toBe(400);
    }
    await publish(seller);
  });

  it.each([
    ['new', 10],
    ['established', 50],
    ['pro', 500],
  ] as const)('lets a %s seller have %i listings online', async (tier, limit) => {
    const seller = await signUp(tier);
    const base = {
      sellerId: seller.id,
      categoryId: category('furniture'),
      cityId: mogadishu.id,
      description: 'x'.repeat(20),
      priceMinor: 100n,
      condition: 'good' as const,
    };
    await prisma.listing.createMany({
      data: [
        ...Array.from({ length: limit - 1 }, (_, i) => ({
          ...base,
          title: `Existing ${String(i)}`,
          status: i % 2 === 0 ? ('active' as const) : ('pending_review' as const),
          expiresAt: ago(-10),
        })),
        // These do not count.
        { ...base, title: 'Expired just now', status: 'active' as const, expiresAt: ago(0.001) },
        { ...base, title: 'Sold', status: 'sold' as const },
      ],
    });
    const drafts = [await create(seller), await create(seller), await create(seller)];
    const responses = await Promise.all(drafts.map(({ id }) => act(seller, id, 'publish')));
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409, 409]);
    const refused = responses.find((response) => response.statusCode === 409);
    expect(refused && errorOf(refused)).toMatchObject({
      code: 'LISTING_LIMIT_REACHED',
      details: { limit },
    });
  });
});

describe('editing', () => {
  const patch = (user: User, id: string, body: object) =>
    call(user, 'PATCH', `/listings/${id}`, body);

  it('changes drafts, photos included, without publishing them', async () => {
    const seller = await signUp('new');
    const listing = await create(seller);
    const mediaIds = [await photo(seller), listing.photos[0]?.mediaId ?? ''];
    const changed = listingOf(
      await patch(seller, listing.id, { title: 'Wooden chair, dark brown', mediaIds }),
    );
    expect(changed).toMatchObject({ status: 'draft', title: 'Wooden chair, dark brown' });
    expect(changed.photos.map((p) => p.mediaId)).toEqual(mediaIds);
    expect((await row(listing.id)).imagePhashSet).toHaveLength(2);
    expect(await events(listing.id)).toEqual(['listing.created', 'listing.updated']);
    expect(badFields(await patch(seller, listing.id, {}))).toEqual(['']);
  });

  it('changes the price of an active listing at any time', async () => {
    const seller = await signUp('new');
    const listing = await create(seller);
    await prisma.listing.update({
      where: { id: listing.id },
      data: { status: 'active', expiresAt: ago(-5) },
    });
    for (const priceMinor of [3_000, 5_000]) {
      const changed = listingOf(await patch(seller, listing.id, { priceMinor }));
      expect(changed).toMatchObject({ status: 'active', priceMinor });
    }
    expect(badFields(await patch(seller, listing.id, { priceMinor: 0 }))).toEqual(['priceMinor']);
    listingOf(await patch(seller, listing.id, { priceMinor: 0, isFree: true }));
    expect(await events(listing.id)).toEqual(
      Array(4).fill('listing.updated').with(0, 'listing.created'),
    );
  });

  it('reviews new texts of new sellers again', async () => {
    const seller = await signUp('new');
    const { id } = await create(seller);
    await prisma.listing.update({
      where: { id },
      data: { status: 'active', expiresAt: ago(-5) },
    });
    const changed = listingOf(await patch(seller, id, { title: 'Something quite different' }));
    expect(changed.status).toBe('pending_review');
  });

  it('does not let a price change get around the review of expensive phones', async () => {
    const seller = await signUp();
    const listing = await active(seller, {
      categoryId: category('smartphones'),
      attributes: { brand: 'samsung', model: 'S24', storage_gb: '128' },
      priceMinor: 1_000,
    });
    const changed = listingOf(await patch(seller, listing.id, { priceMinor: 60_000 }));
    expect(changed.status).toBe('pending_review');
    expect(await openCase(listing.id)).not.toBeNull();
  });

  it('reviews a new category of an active listing', async () => {
    const seller = await signUp();
    const listing = await active(seller);
    const changed = listingOf(
      await patch(seller, listing.id, { categoryId: category('home'), attributes: {} }),
    );
    expect(changed).toMatchObject({ status: 'pending_review', category: { slug: 'home' } });
    expect((await openCase(listing.id))?.details).toMatchObject({ reasons: ['category_changed'] });
    expect(await history(listing.id)).toContain('active>pending_review:category_changed');
    const again = await patch(seller, listing.id, { priceMinor: 1 });
    expect([again.statusCode, errorOf(again)]).toEqual([
      409,
      expect.objectContaining({
        code: 'LISTING_STATE_INVALID',
        details: { status: 'pending_review' },
      }),
    ]);
  });

  it('checks new texts and photos of an active listing again', async () => {
    const seller = await signUp();
    const clean = await active(seller);
    const newTitle = 'Wooden table with four legs';
    expect(listingOf(await patch(seller, clean.id, { title: newTitle })).status).toBe('active');
    expect(
      listingOf(await patch(seller, clean.id, { description: 'Old pistol inside the drawer.' }))
        .status,
    ).toBe('rejected');

    const contact = await active(seller);
    const stripped = listingOf(
      await patch(seller, contact.id, { description: 'Nice table, call 0612345678 today.' }),
    );
    expect(stripped).toMatchObject({
      status: 'pending_review',
      description: 'Nice table, call today.',
    });

    const other = await active(seller);
    const twin = await active(seller);
    const response = await patch(seller, twin.id, { title: other.title });
    expect(errorOf(response)).toMatchObject({
      code: 'DUPLICATE_LISTING',
      details: { existingListingId: other.id },
    });
    expect((await row(twin.id)).title).toBe(twin.title);
    expect(badFields(await patch(seller, twin.id, { mediaIds: [] }))).toEqual(['mediaIds']);
  });

  it('writes nothing when nothing changed', async () => {
    const seller = await signUp();
    const { id, title, priceMinor } = await active(seller);
    listingOf(await patch(seller, id, { title, priceMinor }));
    expect(await events(id)).toEqual(['listing.created', 'listing.active']);
  });
});

describe('sold, renew, bump, remove', () => {
  const shift = (id: string, data: object) => prisma.listing.update({ where: { id }, data });

  it('shows sold listings for 7 days', async () => {
    const seller = await signUp();
    const { id } = await active(seller);
    expect(listingOf(await act(seller, id, 'mark-sold'))).toMatchObject({ status: 'sold' });
    expect(listingOf(await act(seller, id, 'mark-sold')).status).toBe('sold');
    expect(await history(id)).toEqual(['>draft', 'draft>active', 'active>sold']);
    expect(listingOf(await call(null, 'GET', `/listings/${id}`)).status).toBe('sold');
    await shift(id, { soldAt: ago(7) });
    expect((await call(null, 'GET', `/listings/${id}`)).statusCode).toBe(404);
    expect(listingOf(await call(seller, 'GET', `/listings/${id}`)).status).toBe('sold');
  });

  it('renews 3 times, then asks to repost', async () => {
    const seller = await signUp();
    const { id } = await active(seller);
    const early = await act(seller, id, 'renew');
    expect(errorOf(early)).toMatchObject({
      code: 'LISTING_STATE_INVALID',
      details: { status: 'active', renewableFrom: expect.any(String) as string },
    });
    for (const left of [2, 1, 0]) {
      // Once before expiry, then after it.
      await shift(id, { expiresAt: left === 2 ? ago(-2) : ago(5), expiryRemindedAt: new Date() });
      const renewed = listingOf(await act(seller, id, 'renew'));
      expect(renewed).toMatchObject({ status: 'active', owner: { renewalsLeft: left } });
      const saved = await row(id);
      expect(Math.round((Number(saved.expiresAt) - Date.now()) / DAY)).toBe(left === 2 ? 32 : 30);
      expect(saved.expiryRemindedAt).toBeNull();
    }
    await shift(id, { expiresAt: ago(1), status: 'expired' });
    const response = await act(seller, id, 'renew');
    expect([response.statusCode, errorOf(response)]).toEqual([
      409,
      expect.objectContaining({
        code: 'RENEWAL_LIMIT_REACHED',
        details: { action: 'repost' },
      }),
    ]);
  });

  it('checks blocked terms and duplicates when an expired listing comes back', async () => {
    const seller = await signUp();
    const title = 'Kitchen cupboard, white';
    const old = await active(seller, { title });
    await shift(old.id, { expiresAt: ago(1), status: 'expired' });
    const repost = await active(seller, { title });
    expect(errorOf(await act(seller, old.id, 'renew'))).toMatchObject({
      code: 'DUPLICATE_LISTING',
      details: { existingListingId: repost.id },
    });
    await shift(old.id, { title: 'Real AK-47 for a collector' });
    expect(listingOf(await act(seller, old.id, 'renew')).status).toBe('rejected');
  });

  it('bumps once per 7 days', async () => {
    const seller = await signUp();
    const { id } = await active(seller);
    expect(listingOf(await act(seller, id, 'bump')).bumpedAt).not.toBeNull();
    const again = await act(seller, id, 'bump');
    expect([again.statusCode, errorOf(again).code]).toEqual([409, 'BUMP_TOO_SOON']);
    await shift(id, { bumpedAt: ago(7) });
    listingOf(await act(seller, id, 'bump'));
    expect((await events(id)).filter((event) => event === 'listing.bumped')).toHaveLength(2);
    expect(errorOf(await act(seller, (await create(seller)).id, 'bump')).code).toBe(
      'LISTING_STATE_INVALID',
    );
  });

  it('removes softly and closes the review case', async () => {
    const seller = await signUp('new');
    const { id } = await publish(seller);
    expect((await call(seller, 'DELETE', `/listings/${id}`)).statusCode).toBe(204);
    expect((await call(seller, 'DELETE', `/listings/${id}`)).statusCode).toBe(204);
    expect(await row(id)).toMatchObject({
      status: 'removed',
      deletedAt: expect.any(Date) as Date,
    });
    expect(await openCase(id)).toBeNull();
    expect((await call(null, 'GET', `/listings/${id}`)).statusCode).toBe(404);
    expect(listingOf(await call(seller, 'GET', `/listings/${id}`)).status).toBe('removed');
    expect((await events(id)).at(-1)).toBe('listing.removed');
    for (const action of ['publish', 'mark-sold', 'renew', 'bump']) {
      expect((await act(seller, id, action)).statusCode, action).toBe(409);
    }
  });
});

describe('review cases', () => {
  it('keeps a reported listing in the queue when the seller deletes it', async () => {
    const seller = await signUp();
    const { id } = await active(seller);
    await prisma.moderationCase.create({
      data: { targetType: 'listing', targetId: id, source: 'report', priority: 5 },
    });
    // A new finding is added to the open case instead of opening a second one.
    await call(seller, 'PATCH', `/listings/${id}`, { title: 'Table, see www.example.com' });
    expect(await prisma.moderationCase.findMany({ where: { targetId: id } })).toEqual([
      expect.objectContaining({
        source: 'report',
        priority: 50,
        details: expect.objectContaining({ reasons: ['contact_info'] }) as object,
      }),
    ]);
    expect((await call(seller, 'DELETE', `/listings/${id}`)).statusCode).toBe(204);
    expect(await openCase(id)).not.toBeNull();
  });
});

describe('who sees and changes what', () => {
  it('lets only the owner change a listing', async () => {
    const [owner, stranger] = [await signUp(), await signUp()];
    const { id } = await active(owner);
    const before = await row(id);
    const attempts = await Promise.all([
      call(stranger, 'PATCH', `/listings/${id}`, { priceMinor: 1 }),
      call(stranger, 'DELETE', `/listings/${id}`),
      ...['publish', 'mark-sold', 'renew', 'bump'].map((action) => act(stranger, id, action)),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual(Array(6).fill(404));
    const anonymous = await Promise.all([
      call(null, 'PATCH', `/listings/${id}`, { priceMinor: 1 }),
      call(null, 'POST', `/listings/${id}/publish`),
      call(null, 'GET', '/me/listings'),
    ]);
    expect(anonymous.map((response) => response.statusCode)).toEqual([401, 401, 401]);
    expect(await row(id)).toEqual(before);
  });

  it('hides everything that is not online from the public, not from owner and staff', async () => {
    const [owner, stranger, colleague] = [await signUp(), await signUp(), await signUp()];
    const moderator = {
      ...colleague,
      ...(await makeStaff(app, prisma, colleague, 'moderator')),
    };
    const { id } = await active(owner);
    const seen = async (user: User | null) =>
      (await call(user, 'GET', `/listings/${id}`)).statusCode;
    const publicView = listingOf(await call(null, 'GET', `/listings/${id}`));
    expect(publicView.owner).toBeNull();
    for (const status of ['draft', 'pending_review', 'rejected', 'expired', 'removed'] as const) {
      await prisma.listing.update({ where: { id }, data: { status } });
      expect([await seen(null), await seen(stranger)], status).toEqual([404, 404]);
      expect([await seen(owner), await seen(moderator)], status).toEqual([200, 200]);
    }
    // Expired a moment ago; the hourly job has not run yet.
    await prisma.listing.update({
      where: { id },
      data: { status: 'active', expiresAt: ago(0.001) },
    });
    expect(await seen(null)).toBe(404);
    // A banned seller's listings disappear.
    await prisma.listing.update({ where: { id }, data: { expiresAt: ago(-5) } });
    expect(await seen(null)).toBe(200);
    await prisma.user.update({ where: { id: owner.id }, data: { status: 'banned' } });
    expect(await seen(null)).toBe(404);
  });

  it('lists the seller’s own listings by status, page by page', async () => {
    const seller = await signUp();
    await active(await signUp());
    const online = [await active(seller), await active(seller), await active(seller)];
    const open = await create(seller);
    const old = await active(seller);
    const gone = await active(seller);
    await prisma.listing.update({ where: { id: old.id }, data: { expiresAt: ago(1) } });
    await prisma.listing.update({
      where: { id: gone.id },
      data: { status: 'expired', expiresAt: ago(60) },
    });
    const list = async (query: string) => {
      const response = await call(seller, 'GET', `/me/listings${query}`);
      expect(response.statusCode, response.body).toBe(200);
      return ListingPageSchema.parse(response.json());
    };
    const ids = async (query: string) => (await list(query)).listings.map((l) => l.id);
    const newestFirst = online.map((l) => l.id).reverse();
    expect(await ids('?status=active')).toEqual(newestFirst);
    expect(await ids('?status=draft')).toEqual([open.id]);
    expect(await ids('?status=expired')).toEqual([old.id]);
    expect(await ids('')).toEqual([old.id, open.id, ...newestFirst]);
    expect((await call(seller, 'GET', `/listings/${gone.id}`)).statusCode).toBe(404);

    const first = await list('?limit=3');
    const second = await list(`?limit=3&cursor=${first.nextCursor ?? ''}`);
    expect([...first.listings, ...second.listings].map((l) => l.id)).toEqual(await ids(''));
    expect(second.nextCursor).toBeNull();
    expect((await call(seller, 'GET', '/me/listings?status=nonsense')).statusCode).toBe(400);
  });
});

describe('hourly job', () => {
  it('reminds at day 27, expires at day 30, archives, and does each only once', async () => {
    const seller = await signUp();
    const make = async (data: object) => {
      const { id } = await create(seller);
      await prisma.listing.update({ where: { id }, data });
      return id;
    };
    const day26 = await make({ status: 'active', expiresAt: ago(-4) });
    const day27 = await make({ status: 'active', expiresAt: ago(-2.99) });
    const day30 = await make({ status: 'active', expiresAt: ago(0.01), expiryRemindedAt: ago(3) });
    const sold6 = await make({ status: 'sold', soldAt: ago(6) });
    const sold7 = await make({ status: 'sold', soldAt: ago(7) });
    const day90 = await make({ status: 'expired', expiresAt: ago(60) });
    await prisma.idempotencyKey.updateMany({
      where: { userId: seller.id, resourceId: day26 },
      data: { createdAt: ago(3) },
    });

    // Two workers at once.
    const [a, b] = await Promise.all([expiry.run(), expiry.run()]);
    expect(a.reminded + b.reminded).toBe(1);
    await expiry.run();

    const reminders = async (listingId: string) =>
      (
        await prisma.outbox.findMany({
          where: {
            aggregate: 'notification',
            payload: { path: ['listingId'], equals: listingId },
          },
        })
      ).map((e) => e.event);
    expect(await reminders(day26)).toEqual([]);
    expect(await reminders(day27)).toEqual(['listing.expires_soon']);
    expect(await reminders(day30)).toEqual(['listing.expired']);
    expect((await row(day27)).status).toBe('active');
    expect((await row(day30)).status).toBe('expired');
    expect(await history(day30)).toEqual(['>draft', 'active>expired:ttl_reached']);
    expect((await events(day30)).at(-1)).toBe('listing.expired');
    const archived = await Promise.all(
      [sold6, sold7, day90].map(async (id) => (await row(id)).archivedAt !== null),
    );
    expect(archived).toEqual([false, true, true]);
    expect((await events(sold7)).filter((event) => event === 'listing.archived')).toHaveLength(1);
    expect(await prisma.idempotencyKey.count({ where: { resourceId: day26 } })).toBe(0);
    expect(await prisma.idempotencyKey.count({ where: { resourceId: day27 } })).toBe(1);
  });
});

describe('outbox', () => {
  /** Makes the database refuse outbox rows of one listing event. */
  async function withBrokenOutbox(event: string, run: () => Promise<void>): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION fail_outbox() RETURNS trigger AS $$ BEGIN
        IF NEW.event = '${event}' THEN RAISE EXCEPTION 'outbox is broken'; END IF;
        RETURN NEW; END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox FOR EACH ROW EXECUTE FUNCTION fail_outbox()`,
    );
    try {
      await run();
    } finally {
      await prisma.$executeRawUnsafe('DROP FUNCTION fail_outbox CASCADE');
    }
  }

  const snapshot = async (sellerId: string) => ({
    listings: await prisma.listing.findMany({
      where: { sellerId },
      orderBy: { id: 'asc' },
      include: { media: true, statusHistory: true },
    }),
    keys: await prisma.idempotencyKey.count({ where: { userId: sellerId } }),
    cases: await prisma.moderationCase.count(),
    outbox: await prisma.outbox.count(),
  });

  it('writes nothing at all when the outbox row cannot be written', async () => {
    const [seller, beginner] = [await signUp(), await signUp('new')];
    const open = await create(seller);
    const review = await create(beginner);
    const online = await active(seller);
    const ending = await active(seller);
    await prisma.listing.update({ where: { id: ending.id }, data: { expiresAt: ago(-1) } });
    const body = draft({ mediaIds: [await photo(seller)] });
    const steps: [string, User, () => Promise<Response>][] = [
      ['listing.created', seller, () => post(seller, body)],
      ['listing.active', seller, () => act(seller, open.id, 'publish')],
      ['listing.pending_review', beginner, () => act(beginner, review.id, 'publish')],
      [
        'listing.updated',
        seller,
        () => call(seller, 'PATCH', `/listings/${online.id}`, { priceMinor: 1 }),
      ],
      ['listing.renewed', seller, () => act(seller, ending.id, 'renew')],
      ['listing.bumped', seller, () => act(seller, online.id, 'bump')],
      ['listing.sold', seller, () => act(seller, online.id, 'mark-sold')],
      ['listing.removed', seller, () => call(seller, 'DELETE', `/listings/${online.id}`)],
    ];
    for (const [event, user, step] of steps) {
      const before = await snapshot(user.id);
      await withBrokenOutbox(event, async () => {
        expect((await step()).statusCode, event).toBe(500);
      });
      expect(await snapshot(user.id), event).toEqual(before);
      expect((await step()).statusCode, event).toBeLessThan(300);
    }
  });

  it('keeps the hourly job atomic too', async () => {
    const { id } = await active(await signUp());
    await prisma.listing.update({ where: { id }, data: { expiresAt: ago(1) } });
    await withBrokenOutbox('listing.expired', async () => {
      await expect(expiry.run()).rejects.toThrow('outbox is broken');
    });
    expect((await row(id)).status).toBe('active');
    expect(await history(id)).toHaveLength(2);
  });
});

describe('worker process', () => {
  it('runs the sweep on its own', async () => {
    const { id } = await active(await signUp());
    await prisma.listing.update({ where: { id }, data: { expiresAt: ago(1) } });
    const worker = await NestFactory.createApplicationContext(
      WorkerModule.forRoot(config),
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
      { logger: false },
    );
    try {
      await expect
        .poll(async () => (await row(id)).status, { timeout: 15_000, interval: 100 })
        .toBe('expired');
    } finally {
      await worker.close();
      await dropSearchIndex(config);
    }
  });
});

describe('speed', () => {
  it('publishes 10 photos in under a second with 20,000 other listings online', async () => {
    const [crowd, seller] = [await signUp(), await signUp()];
    await prisma.$executeRaw`
      INSERT INTO listings (id, seller_id, category_id, city_id, title, description, price_minor,
        condition, status, updated_at, image_phash_set, image_phash_bands)
      SELECT gen_random_uuid(), ${crowd.id}::uuid, ${category('home')}::uuid, ${mogadishu.id}::uuid,
        'Crowd ' || i, 'x', 1, 'good', 'active', now(), photo.hashes,
        ARRAY(SELECT (band << 16) | ('x' || substr(hash, band * 4 + 1, 4))::bit(16)::int
              FROM unnest(photo.hashes) AS hash, generate_series(0, 3) AS band)
      FROM generate_series(1, 20000) AS i
      CROSS JOIN LATERAL (
        SELECT ARRAY(SELECT substr(md5(i || '-' || k), 1, 16) FROM generate_series(1, 4) AS k) AS hashes
      ) AS photo`;
    await prisma.$executeRaw`ANALYZE listings`;
    // The best of three: one slow try says more about a busy computer than about the code.
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const mediaIds = await Promise.all(Array.from({ length: 10 }, () => photo(seller)));
      const listing = await create(seller, { mediaIds, title: `Wooden table number ${String(i)}` });
      const started = performance.now();
      expect(listingOf(await act(seller, listing.id, 'publish')).status).toBe('active');
      times.push(performance.now() - started);
      await prisma.listing.update({ where: { id: listing.id }, data: { status: 'removed' } });
    }
    expect(Math.min(...times)).toBeLessThan(1000);

    // And it still finds a copy among them.
    const copy = await publish(seller, {
      mediaIds: [await photo(seller, createHash('md5').update('777-3').digest('hex').slice(0, 16))],
    });
    expect((await openCase(copy.id))?.details).toMatchObject({ reasons: ['copied_photo'] });
  });
});
