// Uploads end to end: the API and a real worker (its own Nest context, no HTTP) against
// throwaway Postgres database and MinIO buckets, and Redis database index 10 (flushed).
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';

import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketPolicyCommand,
} from '@aws-sdk/client-s3';
import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  LEGAL_VERSIONS,
  MediaSchema,
  MeSchema,
  OtpVerifyResponseSchema,
  UploadUrlResponseSchema,
  VARIANT_NAMES,
} from '@celis/contracts';
import type { ErrorResponse, Media, UploadUrlBody } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { createS3Client } from '../src/infra/storage/storage.module.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { originalKey, variantPrefix } from '../src/modules/media/index.js';
import { MediaCleanupService, MediaProcessingService } from '../src/modules/media-worker/index.js';
import { WorkerModule } from '../src/worker.module.js';

import {
  fakeJpeg,
  hasGps,
  heicPhoto,
  largePhotoWithGps,
  rotatedPortrait,
  tinyImage,
  transparentPng,
} from './support/media-fixtures.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { ListingStatus, PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { S3Client } from '@aws-sdk/client-s3';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const run = randomUUID().slice(0, 8);
const BUCKETS = { originals: `celis-test-${run}-originals`, public: `celis-test-${run}-public` };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Blueprint §1.4, KB = 1,000 bytes. */
const BUDGET = { thumb: 10_000, card: 25_000, full: 120_000, fullAvif: 120_000 };

let app: NestFastifyApplication;
let worker: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let s3: S3Client;
let visionApi: Server;
/** What the fake vision API answers. */
let vision: { status: number; score: number } = { status: 200, score: 0.01 };

interface User {
  id: string;
  token: string;
  deviceId: string;
}

const call = (
  user: User,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
) =>
  app.inject({
    method,
    url: `/v1${path}`,
    headers: { authorization: `Bearer ${user.token}`, 'x-device-id': user.deviceId },
    ...(payload ? { payload } : {}),
  });

const codeOf = (response: { json: () => unknown }) => (response.json() as ErrorResponse).error.code;

async function signUp(): Promise<User> {
  const deviceId = randomUUID();
  const phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, headers: { 'x-device-id': deviceId }, payload });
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
  return { id: body.user.id, token: body.accessToken, deviceId };
}

const describeFile = (file: Buffer, over: Partial<UploadUrlBody> = {}): UploadUrlBody => ({
  kind: 'listing',
  contentType: 'image/jpeg',
  bytes: file.length,
  sha256: createHash('sha256').update(file).digest('hex'),
  ...over,
});

async function reserve(user: User, body: UploadUrlBody) {
  const response = await call(user, 'POST', '/media/upload-url', body);
  expect(response.statusCode, response.body).toBe(200);
  return UploadUrlResponseSchema.parse(response.json());
}

async function put(
  upload: { uploadUrl: string | null; headers: Record<string, string> },
  file: Buffer,
) {
  if (upload.uploadUrl === null) throw new Error('nothing to upload');
  return fetch(upload.uploadUrl, {
    method: 'PUT',
    headers: upload.headers,
    body: new Uint8Array(file),
  });
}

/** upload-url → PUT → complete, the way an app does it. */
async function upload(
  user: User,
  file: Buffer,
  over: Partial<UploadUrlBody> = {},
): Promise<string> {
  const reserved = await reserve(user, describeFile(file, over));
  const stored = await put(reserved, file);
  expect(stored.status, await stored.text()).toBe(200);
  const completed = await call(user, 'POST', `/media/${reserved.mediaId}/complete`);
  expect(completed.statusCode, completed.body).toBe(202);
  expect(MediaSchema.parse(completed.json()).status).toMatch(/processing|ready/);
  return reserved.mediaId;
}

async function getMedia(user: User, id: string): Promise<Media> {
  const response = await call(user, 'GET', `/media/${id}`);
  expect(response.statusCode, response.body).toBe(200);
  return MediaSchema.parse(response.json());
}

/** Polls like an app until the worker is done. */
async function settled(user: User, id: string): Promise<Media> {
  const deadline = Date.now() + 25_000;
  for (;;) {
    const media = await getMedia(user, id);
    if (media.status === 'ready' || media.status === 'rejected') return media;
    if (Date.now() > deadline) throw new Error(`still ${media.status}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function objectsIn(bucket: string, prefix = ''): Promise<string[]> {
  const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }));
  return (page.Contents ?? []).map((object) => object.Key ?? '');
}
const publicFiles = (id: string) => objectsIn(BUCKETS.public, variantPrefix(id));
const hasOriginal = async (id: string) =>
  (await objectsIn(BUCKETS.originals, originalKey(id))).length === 1;

/** A processed upload without waiting for the queue. */
async function readyMedia(user: User, over: Partial<UploadUrlBody> = {}): Promise<string> {
  const file = await sharp({
    create: {
      width: 60,
      height: 40,
      channels: 3,
      background: { r: randomInt(256), g: randomInt(256), b: randomInt(256) },
    },
  })
    .png()
    .withExif({ IFD0: { ImageDescription: randomUUID() } })
    .toBuffer();
  const id = await upload(user, file, { contentType: 'image/png', ...over });
  expect((await settled(user, id)).status).toBe('ready');
  return id;
}

async function attachToListing(user: User, mediaId: string, status: ListingStatus, endedAt: Date) {
  const [category, city] = await Promise.all([
    prisma.category.findUniqueOrThrow({ where: { slug: 'books' } }),
    prisma.city.findUniqueOrThrow({ where: { slug: 'mogadishu' } }),
  ]);
  return prisma.listing.create({
    data: {
      sellerId: user.id,
      categoryId: category.id,
      cityId: city.id,
      title: 'Buug',
      description: 'Buug',
      priceMinor: 100n,
      condition: 'good',
      status,
      expiresAt: status === 'expired' ? endedAt : null,
      deletedAt: status === 'removed' ? endedAt : null,
      media: { create: { mediaId, position: 0 } },
    },
  });
}

/** Moves a row's clock back. Raw SQL, because Prisma sets updated_at itself. */
const age = (id: string, ms: number) =>
  prisma.$executeRaw`
    UPDATE media SET created_at = created_at - ${ms} * interval '1 millisecond',
      updated_at = updated_at - ${ms} * interval '1 millisecond'
    WHERE id = ${id}::uuid`;

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_media' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});

  visionApi = createServer((request, response) => {
    request.resume().on('end', () => {
      response.writeHead(vision.status, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({ score: vision.score, labels: [{ name: 'test', score: vision.score }] }),
      );
    });
  });
  await new Promise<void>((resolve) => visionApi.listen(0, '127.0.0.1', resolve));

  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/10';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();

  config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    SMS_CONSOLE_ENABLED: 'true',
    S3_BUCKET_ORIGINALS: BUCKETS.originals,
    S3_BUCKET_PUBLIC: BUCKETS.public,
    S3_PRESIGN_ENDPOINT: '',
    MEDIA_PUBLIC_BASE_URL: '',
    IMAGE_SAFETY_PROVIDER: 'http',
    IMAGE_SAFETY_URL: `http://127.0.0.1:${String((visionApi.address() as AddressInfo).port)}/`,
    IMAGE_SAFETY_API_KEY: 'test',
  });
  s3 = createS3Client(config);
  for (const Bucket of Object.values(BUCKETS)) await s3.send(new CreateBucketCommand({ Bucket }));
  // Like the local bucket and the CDN: anyone may read variants, nobody may list them.
  await s3.send(
    new PutBucketPolicyCommand({
      Bucket: BUCKETS.public,
      Policy: JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { AWS: ['*'] },
            Action: ['s3:GetObject'],
            Resource: [`arn:aws:s3:::${BUCKETS.public}/*`],
          },
        ],
      }),
    }),
  );
  app = await createTestApp(config);
  worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
}, 120_000);

beforeEach(async () => {
  vision = { status: 200, score: 0.01 };
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
});

afterAll(async () => {
  await worker.close();
  await dropSearchIndex(config);
  await app.close();
  for (const Bucket of Object.values(BUCKETS)) {
    for (const Key of await objectsIn(Bucket))
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    await s3.send(new DeleteBucketCommand({ Bucket }));
  }
  s3.destroy();
  await prisma.$disconnect();
  await redis.flushdb();
  redis.disconnect();
  await db.drop();
  visionApi.close();
}, 60_000);

describe('upload → process → deliver', () => {
  it.each([
    ['a 4 MB JPEG with GPS', largePhotoWithGps, 'image/jpeg', [4000, 3000], [1080, 810]],
    ['a rotated portrait', rotatedPortrait, 'image/jpeg', [900, 1200], [900, 1200]],
    ['a transparent PNG', transparentPng, 'image/png', [800, 600], [800, 600]],
    ['a tiny WebP', tinyImage, 'image/webp', [48, 36], [48, 36]],
    ['an iPhone HEIC', heicPhoto, 'image/heic', [1200, 900], [1080, 810]],
  ] as const)('%s', async (name, fixture, contentType, original, full) => {
    const user = await signUp();
    const file = await fixture();
    if (name.includes('4 MB')) expect(file.length / 1e6).toBeGreaterThan(3.7);
    if (!/PNG|WebP/.test(name)) expect(await hasGps(file), 'the fixture must have GPS').toBe(true);

    const media = await settled(user, await upload(user, file, { contentType }));
    expect(media).toMatchObject({
      status: 'ready',
      rejectionReason: null,
      width: original[0],
      height: original[1],
      blurhash: expect.stringMatching(/^.{20,}$/) as string,
      variants: { full: { w: full[0], h: full[1] } },
    });

    for (const variant of VARIANT_NAMES) {
      const info = media.variants?.[variant];
      if (!info) throw new Error(`no ${variant}`);
      const response = await fetch(info.url);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(response.headers.get('content-type')).toBe(
        variant === 'fullAvif' ? 'image/avif' : 'image/webp',
      );
      const body = Buffer.from(await response.arrayBuffer());
      expect(body.length).toBe(info.bytes);
      expect(body.length, variant).toBeLessThanOrEqual(BUDGET[variant]);
      const metadata = await sharp(body).metadata();
      expect([metadata.width, metadata.height]).toEqual([info.w, info.h]);
      expect(metadata).not.toHaveProperty('exif');
      expect(metadata).not.toHaveProperty('xmp');
      expect(metadata).not.toHaveProperty('iptc');
      expect(metadata).not.toHaveProperty('orientation');
      expect(body.includes('Exif')).toBe(false);
      expect(body.includes('TestPhone')).toBe(false);
    }

    const row = await prisma.media.findUniqueOrThrow({ where: { id: media.id } });
    expect(row).toMatchObject({
      mime: contentType,
      bytes: file.length,
      nsfwScore: expect.closeTo(0.01) as number,
    });
    expect(row.phash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('turns a sideways photo upright', async () => {
    const user = await signUp();
    const media = await settled(user, await upload(user, await rotatedPortrait()));
    const card = Buffer.from(await (await fetch(media.variants?.card.url ?? '')).arrayBuffer());
    const top = await sharp(card).extract({ left: 100, top: 50, width: 50, height: 50 }).toBuffer();
    const bottom = await sharp(card)
      .extract({ left: 100, top: 450, width: 50, height: 50 })
      .toBuffer();
    expect((await sharp(top).stats()).dominant).toMatchObject({
      b: expect.toSatisfy((b: number) => b < 80) as number,
    });
    expect((await sharp(bottom).stats()).dominant).toMatchObject({
      r: expect.toSatisfy((r: number) => r < 80) as number,
    });
  });

  it('keeps originals private', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    const url = `${loadTestConfig().s3.endpoint}/${BUCKETS.originals}/${originalKey(id)}`;
    expect((await fetch(url)).status).toBe(403);
    expect((await getMedia(user, id)).variants?.full.url).not.toContain(BUCKETS.originals);
  });
});

describe('refused files', () => {
  it('rejects a non-image renamed to .jpg and publishes nothing', async () => {
    const user = await signUp();
    const id = await upload(user, fakeJpeg());
    expect(await settled(user, id)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'not_an_image',
      variants: null,
    });
    expect(await publicFiles(id)).toEqual([]);
  });

  it('rejects a damaged image and one that is not the announced file', async () => {
    const user = await signUp();
    const whole = await rotatedPortrait();
    const cut = await upload(user, whole.subarray(0, Math.floor(whole.length / 2)));
    expect((await settled(user, cut)).rejectionReason).toBe('unreadable');
    const other = await upload(user, whole, { sha256: 'a'.repeat(64) });
    expect((await settled(user, other)).rejectionReason).toBe('checksum_mismatch');
  });

  it('refuses an unsafe image, opens one moderation case and publishes nothing', async () => {
    vision = { status: 200, score: 0.93 };
    const user = await signUp();
    const id = await upload(user, await tinyImage(), { contentType: 'image/webp' });
    expect(await settled(user, id)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'unsafe',
      variants: null,
    });
    await worker.get(MediaProcessingService).process(id);
    const cases = await prisma.moderationCase.findMany({ where: { targetId: id } });
    expect(cases).toMatchObject([
      { targetType: 'media', source: 'auto', priority: 93, decidedAt: null },
    ]);
    expect(await publicFiles(id)).toEqual([]);
    const row = await prisma.media.findUniqueOrThrow({ where: { id } });
    expect(row.moderationLabels).toEqual([{ name: 'test', score: 0.93 }]);

    // The moderator needs the original, so the orphan cleanup waits for the decision.
    const cleanup = worker.get(MediaCleanupService);
    await age(id, 2 * DAY);
    await cleanup.run();
    expect(await hasOriginal(id)).toBe(true);
    await prisma.moderationCase.updateMany({
      where: { targetId: id },
      data: { decidedAt: new Date() },
    });
    await cleanup.run();
    expect(await hasOriginal(id)).toBe(false);
  });

  it('does not publish a photo while the safety check is failing', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    await prisma.media.update({ where: { id }, data: { status: 'processing' } });
    vision = { status: 500, score: 0 };
    await expect(worker.get(MediaProcessingService).process(id)).rejects.toThrow('500');
    expect((await getMedia(user, id)).status).toBe('processing');
  });
});

describe('POST /v1/media/upload-url', () => {
  it('needs a signed-in user and a valid body', async () => {
    const body = describeFile(await tinyImage());
    const anonymous = await app.inject({
      method: 'POST',
      url: '/v1/media/upload-url',
      payload: body,
    });
    expect(anonymous.statusCode).toBe(401);
    const user = await signUp();
    for (const bad of [
      { bytes: 5 * 1024 * 1024 + 1 },
      { contentType: 'image/svg+xml' },
      { kind: 'chat' },
    ]) {
      const response = await call(user, 'POST', '/media/upload-url', { ...body, ...bad });
      expect(response.statusCode).toBe(400);
    }
  });

  it('gives a URL that takes only the announced size and type, for 10 minutes', async () => {
    const user = await signUp();
    const file = await tinyImage();
    const before = Date.now();
    const reserved = await reserve(user, describeFile(file, { contentType: 'image/webp' }));
    expect(new Date(reserved.expiresAt ?? 0).getTime() - before).toBeLessThanOrEqual(601_000);
    expect(new URL(reserved.uploadUrl ?? '').searchParams.get('X-Amz-Expires')).toBe('600');
    expect(reserved.headers).toEqual({ 'Content-Type': 'image/webp' });

    expect((await put(reserved, Buffer.concat([file, Buffer.from('x')]))).status).toBe(403);
    const html = { ...reserved, headers: { 'Content-Type': 'text/html' } };
    expect((await put(html, file)).status).toBe(403);
    expect((await put(reserved, file)).status).toBe(200);
  });

  it('reuses the same file of the same user and kind, but never of someone else', async () => {
    const [user, other] = [await signUp(), await signUp()];
    const file = await rotatedPortrait();
    const body = describeFile(file);
    const first = await reserve(user, body);
    expect((await reserve(user, body)).mediaId).toBe(first.mediaId);

    const id = await upload(user, file);
    expect(id).toBe(first.mediaId);
    await settled(user, id);
    expect(await reserve(user, body)).toEqual({
      mediaId: id,
      status: 'ready',
      uploadUrl: null,
      headers: {},
      expiresAt: null,
    });
    expect((await reserve(other, body)).mediaId).not.toBe(id);
    expect((await reserve(user, { ...body, kind: 'avatar' })).mediaId).not.toBe(id);
  });

  it('creates one row for simultaneous requests, and a new one after a rejection', async () => {
    const user = await signUp();
    const body = describeFile(fakeJpeg());
    const all = await Promise.all(Array.from({ length: 6 }, () => reserve(user, body)));
    expect(new Set(all.map((reserved) => reserved.mediaId)).size).toBe(1);
    const rejected = await upload(user, fakeJpeg());
    await settled(user, rejected);
    expect((await reserve(user, body)).mediaId).not.toBe(rejected);
  });

  it('allows 40 new photos a day for a new account; retries of one photo are free', async () => {
    const user = await signUp();
    const body = (n: number) => describeFile(Buffer.from(String(n)));
    for (let n = 0; n < 40; n++) await reserve(user, body(n));
    await reserve(user, body(0));
    const refused = await call(user, 'POST', '/media/upload-url', body(40));
    expect(refused.statusCode).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('POST /v1/media/:id/complete and GET /v1/media/:id', () => {
  it('needs the file to be there, with the announced size', async () => {
    const user = await signUp();
    const file = await tinyImage();
    const reserved = await reserve(user, describeFile(file, { contentType: 'image/webp' }));
    const complete = () => call(user, 'POST', `/media/${reserved.mediaId}/complete`);
    expect(codeOf(await complete())).toBe('MEDIA_NOT_UPLOADED');
    await put(reserved, file);
    await prisma.media.update({ where: { id: reserved.mediaId }, data: { bytes: 1 } });
    const mismatch = await complete();
    expect(mismatch.statusCode).toBe(409);
    expect(codeOf(mismatch)).toBe('MEDIA_SIZE_MISMATCH');
  });

  it('can be repeated, also after processing', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    const again = await call(user, 'POST', `/media/${id}/complete`);
    expect(again.statusCode).toBe(202);
    expect(MediaSchema.parse(again.json()).status).toBe('ready');
  });

  it("hides other people's uploads", async () => {
    const [owner, other] = [await signUp(), await signUp()];
    const id = await readyMedia(owner);
    expect((await call(other, 'GET', `/media/${id}`)).statusCode).toBe(404);
    expect((await call(other, 'POST', `/media/${id}/complete`)).statusCode).toBe(404);
    expect((await call(owner, 'GET', '/media/not-a-uuid')).statusCode).toBe(400);
  });
});

describe('avatars and account deletion', () => {
  it('shows the avatar in /v1/me and deletes every file with the account', async () => {
    const user = await signUp();
    const [avatar, photo] = [await readyMedia(user, { kind: 'avatar' }), await readyMedia(user)];
    expect((await call(user, 'PATCH', '/me', { avatarMediaId: photo })).statusCode).toBe(400);
    const me = MeSchema.parse((await call(user, 'PATCH', '/me', { avatarMediaId: avatar })).json());
    expect(me.avatarUrl).toBe((await getMedia(user, avatar)).variants?.card.url);

    expect((await call(user, 'DELETE', '/me')).statusCode).toBeLessThan(300);
    // The purge job runs in the worker.
    await expect
      .poll(
        async () => [
          await hasOriginal(avatar),
          await hasOriginal(photo),
          (await publicFiles(avatar)).length,
          (await publicFiles(photo)).length,
        ],
        { timeout: 15_000 },
      )
      .toEqual([false, false, 0, 0]);
  });

  it('leaves nothing public when the account is deleted during processing', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    await prisma.media.update({ where: { id }, data: { status: 'processing' } });
    const processing = worker.get(MediaProcessingService).process(id);
    await prisma.media.update({ where: { id }, data: { deletedAt: new Date() } });
    await processing;
    await worker.get(MediaCleanupService).purgeDeleted({ ownerId: user.id });
    expect(await publicFiles(id)).toEqual([]);
  });
});

describe('cleanup', () => {
  it('deletes uploads nobody used for 24 hours, and only those', async () => {
    const user = await signUp();
    const orphan = await readyMedia(user);
    const fresh = await readyMedia(user);
    const attached = await readyMedia(user);
    const avatar = await readyMedia(user, { kind: 'avatar' });
    const { mediaId: neverSent } = await reserve(user, describeFile(Buffer.from('never sent')));
    await attachToListing(user, attached, 'active', new Date());
    await call(user, 'PATCH', '/me', { avatarMediaId: avatar });
    for (const id of [orphan, attached, avatar, neverSent]) await age(id, 25 * HOUR);
    await age(fresh, 23 * HOUR);

    const cleanup = worker.get(MediaCleanupService);
    await cleanup.run();
    expect(await hasOriginal(orphan)).toBe(false);
    expect(await publicFiles(orphan)).toEqual([]);
    expect((await call(user, 'GET', `/media/${orphan}`)).statusCode).toBe(404);
    expect((await call(user, 'GET', `/media/${neverSent}`)).statusCode).toBe(404);
    for (const id of [fresh, attached, avatar]) {
      expect(await hasOriginal(id)).toBe(true);
      expect(await publicFiles(id)).toHaveLength(4);
    }

    // Marked as finally purged only once its upload URL can no longer bring the file back.
    const purgedAt = async () =>
      (await prisma.media.findUniqueOrThrow({ where: { id: orphan } })).purgedAt;
    expect(await purgedAt()).toBeNull();
    await cleanup.run(new Date(Date.now() + 20 * 60_000));
    expect(await purgedAt()).not.toBeNull();
  });

  it('skips a photo that is being attached at that moment', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    await age(id, 2 * DAY);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM media WHERE id = ${id}::uuid FOR SHARE`;
      await worker.get(MediaCleanupService).run();
    });
    expect(await hasOriginal(id)).toBe(true);
  });

  it('deletes originals 90 days after every listing using them ended; variants stay', async () => {
    const user = await signUp();
    const ago = (days: number) => new Date(Date.now() - days * DAY);
    const cases = {
      removedLongAgo: await readyMedia(user),
      expiredLongAgo: await readyMedia(user),
      removedLately: await readyMedia(user),
      sold: await readyMedia(user),
      stillUsedElsewhere: await readyMedia(user),
    };
    await attachToListing(user, cases.removedLongAgo, 'removed', ago(91));
    await attachToListing(user, cases.expiredLongAgo, 'expired', ago(91));
    await attachToListing(user, cases.removedLately, 'removed', ago(89));
    await attachToListing(user, cases.sold, 'sold', ago(200));
    await attachToListing(user, cases.stillUsedElsewhere, 'removed', ago(91));
    await attachToListing(user, cases.stillUsedElsewhere, 'active', ago(0));
    for (const id of Object.values(cases)) await age(id, 200 * DAY);

    await worker.get(MediaCleanupService).run();
    const kept = await Promise.all(
      Object.entries(cases).map(async ([name, id]) => [name, await hasOriginal(id)] as const),
    );
    expect(Object.fromEntries(kept)).toEqual({
      removedLongAgo: false,
      expiredLongAgo: false,
      removedLately: true,
      sold: true,
      stillUsedElsewhere: true,
    });
    expect(await publicFiles(cases.expiredLongAgo)).toHaveLength(4);
  });

  it('queues uploads again whose job was lost', async () => {
    const user = await signUp();
    const id = await readyMedia(user);
    await prisma.media.update({ where: { id }, data: { status: 'processing' } });
    await age(id, HOUR);
    expect((await worker.get(MediaCleanupService).run()).requeued).toBeGreaterThanOrEqual(1);
    expect((await settled(user, id)).status).toBe('ready');
  });

  it('is scheduled every hour by the worker', async () => {
    expect(await redis.keys('celis:media:repeat:*')).not.toEqual([]);
    const id = await readyMedia(await signUp());
    const [key] = await publicFiles(id);
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKETS.public, Key: key ?? '' }));
    expect(head.CacheControl).toBe('public, max-age=31536000, immutable');
  });
});
