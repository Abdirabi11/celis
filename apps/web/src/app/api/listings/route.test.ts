import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GET } from './route';

vi.mock('next-intl/server', () => ({
  getTranslations: ({ locale }: { locale: string }) =>
    Promise.resolve((key: string) => `${locale}:${key}`),
}));

const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

const get = (query: string) =>
  GET(
    new NextRequest(`https://celis.test/api/listings?${query}`, {
      headers: { 'x-forwarded-for': '203.0.113.7' },
    }),
  );

it('passes the search on for the address of the visitor, and answers with cards', async () => {
  api.mockResolvedValue(
    Response.json({
      listings: [
        {
          id: '01a2c281-d605-798b-a317-12cdaa79a4e4',
          title: 'Dirac',
          priceMinor: 0,
          currency: 'USD',
          city: 'Mogadishu',
          district: 'Hodan',
          image: null,
          blurhash: null,
          publishedAt: new Date().toISOString(),
        },
      ],
      nextCursor: 'c2',
      total: null,
      facets: null,
      degraded: false,
    }),
  );
  const response = await get(
    'city=mogadishu&price_max=20&attrs[brand]=dell,hp&cursor=c1&locale=en',
  );
  expect(await response.json()).toEqual({
    cards: [
      expect.objectContaining({
        href: '/en/listing/01a2c281-d605-798b-a317-12cdaa79a4e4-dirac',
        price: 'en:free',
        place: 'Hodan',
      }),
    ],
    nextCursor: 'c2',
  });
  const [url = '', init] = api.mock.calls[0] ?? [];
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
    city: 'mogadishu',
    price_max: '2000',
    'attrs[brand]': 'dell,hp',
    cursor: 'c1',
    locale: 'en',
    facets: '0',
  });
  expect(new Headers(init?.headers).get('x-forwarded-for')).toBe('203.0.113.7');
  expect(init?.cache).toBe('no-store');
});

it('says when a cursor is refused', async () => {
  api.mockResolvedValue(
    Response.json({ error: { code: 'VALIDATION_FAILED', message: 'x' } }, { status: 400 }),
  );
  const response = await get('cursor=broken');
  expect([response.status, await response.json()]).toEqual([
    400,
    { error: { code: 'VALIDATION_FAILED' } },
  ]);
});
