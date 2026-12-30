import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { cookiesOf, makeSession } from '@/test/session';

import { POST as removeAttribute } from './attributes/[id]/delete/route';
import { POST as updateCategory } from './categories/[id]/update/route';
import { POST as createCategory } from './categories/route';

const ID = '019b0000-0000-7000-8000-000000000009';
const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

async function request(body: object, site = 'same-origin') {
  const jar = await cookiesOf(makeSession());
  return new NextRequest('https://admin.test/api', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: {
      cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
      'sec-fetch-site': site,
    },
  });
}
const withId = { params: Promise.resolve({ id: ID }) };

it('passes a change on as the signed-in staff member', async () => {
  api.mockResolvedValue(Response.json({ id: ID }));
  const response = await updateCategory(await request({ icon: 'car' }), withId);
  expect(response.status).toBe(200);
  const [url, init] = api.mock.calls[0] ?? [];
  expect(url).toBe(`http://api.test/v1/admin/categories/${ID}`);
  expect(init).toMatchObject({ method: 'PATCH', body: '{"icon":"car"}' });
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer access-1');
});

it('says what is in the way, but not everything the API says', async () => {
  const details = { isRequired: true, listings: 2, activeListings: 1, savedSearches: 0 };
  const refuse = (code: string, status: number) =>
    api.mockResolvedValue(Response.json({ error: { code, message: 'x', details } }, { status }));
  refuse('ATTRIBUTE_IN_USE', 409);
  const first = await removeAttribute(await request({ acknowledged: 'false' }), withId);
  expect([first.status, await first.json()]).toEqual([
    409,
    { error: { code: 'ATTRIBUTE_IN_USE', details } },
  ]);
  expect(api.mock.calls[0]?.[0]).toBe(
    `http://api.test/v1/admin/attributes/${ID}?acknowledged=false`,
  );
  refuse('FORBIDDEN', 403);
  const second = await removeAttribute(await request({}), withId);
  expect(await second.json()).toEqual({ error: { code: 'FORBIDDEN' } });
});

it('refuses other sites and bodies that make no sense', async () => {
  const body = { slug: 'cars', names: { so: 'Baabuur' } };
  expect((await createCategory(await request(body, 'cross-site'))).status).toBe(403);
  expect((await createCategory(await request({ slug: 'Cars!' }))).status).toBe(400);
  expect(api).not.toHaveBeenCalled();
});
