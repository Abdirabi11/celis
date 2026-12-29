// Users, places and listings for suites that look at the API as a whole.
import { randomInt, randomUUID } from 'node:crypto';

import { LEGAL_VERSIONS, OtpVerifyResponseSchema, VARIANT_NAMES } from '@celis/contracts';

import { SmsRouter } from '../../src/modules/auth/index.js';

import type { ListingStatus, PrismaClient } from '../../src/generated/prisma/client.js';
import type { ConsoleSmsProvider } from '../../src/modules/auth/index.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

export interface Actor {
  id: string;
  token: string;
  deviceId: string;
}

export interface Place {
  categoryId: string;
  cityId: string;
  districtId: string;
}

/** Signs up with a phone number. Uses up rate limits: clear them before. */
export async function signUp(app: NestFastifyApplication): Promise<Actor> {
  const phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  const deviceId = randomUUID();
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
  if (response.statusCode !== 200) throw new Error(response.body);
  const { user, accessToken } = OtpVerifyResponseSchema.parse(response.json());
  return { id: user.id, token: accessToken, deviceId };
}

export async function findPlace(prisma: PrismaClient): Promise<Place> {
  const city = await prisma.city.findUniqueOrThrow({
    where: { slug: 'mogadishu' },
    include: { districts: { take: 1 } },
  });
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: 'furniture' } });
  return { categoryId: category.id, cityId: city.id, districtId: city.districts[0]?.id ?? '' };
}

export async function addListing(
  prisma: PrismaClient,
  sellerId: string,
  place: Place,
  status: ListingStatus,
): Promise<string> {
  const media = await prisma.media.create({
    data: {
      ownerId: sellerId,
      kind: 'listing',
      status: 'ready',
      storageKeyOriginal: `t/${randomUUID()}`,
      variants: Object.fromEntries(
        VARIANT_NAMES.map((name) => [name, { key: `m/${name}.webp`, w: 4, h: 3, bytes: 9 }]),
      ),
    },
  });
  const online = status !== 'draft';
  const { id } = await prisma.listing.create({
    data: {
      sellerId,
      ...place,
      title: 'Wooden table',
      description: 'Solid wood, a few scratches.',
      priceMinor: 4_000n,
      condition: 'good',
      status,
      publishedAt: online ? new Date() : null,
      expiresAt: online ? new Date(Date.now() + 20 * 86_400_000) : null,
      media: { create: { mediaId: media.id, position: 0 } },
    },
  });
  return id;
}
