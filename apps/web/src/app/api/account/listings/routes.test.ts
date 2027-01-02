import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { checkForm } from '@celis/selling/form';
import { catalog, goodForm, id } from '@celis/selling/testing';

import { SESSION_COOKIE } from '@/server/session';
import { cookieOf, makeSession } from '@/test/session';

import { POST as uploadUrl } from '../media/upload-url/route';

import { POST as publish } from './[id]/publish/route';
import { POST as stateOf } from './[id]/state/route';
import { POST as create } from './route';

const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

const post = async (body: unknown) =>
  new NextRequest('https://celis.test/api', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'sec-fetch-site': 'same-origin', cookie: await cookieOf(makeSession()) },
  });
const context = { params: Promise.resolve({ id: id(1) }) };
const listing = {
  id: id(1),
  status: 'draft',
  title: goodForm.title,
  updatedAt: '2026-12-31T10:00:00.000Z',
  description: 'not needed by the form',
  owner: { rejectionReason: null },
};

it('passes the key of the browser on, so that a repeated request makes no second draft', async () => {
  api.mockResolvedValue(Response.json(listing, { status: 201 }));
  const { body } = checkForm(goodForm, catalog);
  const response = await create(await post({ idempotencyKey: id(9), listing: body }), undefined);
  expect(await response.json()).toEqual({
    id: id(1),
    status: 'draft',
    title: goodForm.title,
    updatedAt: listing.updatedAt,
    rejectionReason: null,
  });
  const [url, init] = api.mock.calls[0] ?? [];
  expect(url).toBe('http://api.test/v1/listings');
  expect(new Headers(init?.headers).get('idempotency-key')).toBe(id(9));
});

it('refuses what the shared rules refuse, without asking the API', async () => {
  const { body } = checkForm(goodForm, catalog);
  const bad = { ...body, title: 'short' };
  expect(
    (await create(await post({ idempotencyKey: id(9), listing: bad }), undefined)).status,
  ).toBe(400);
  expect(api).not.toHaveBeenCalled();
});

it('says which listing a new one would repeat', async () => {
  const details = { existingListingId: id(7) };
  api.mockResolvedValue(
    Response.json({ error: { code: 'DUPLICATE_LISTING', message: 'x', details } }, { status: 409 }),
  );
  const response = await publish(await post({}), context);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: { code: 'DUPLICATE_LISTING', details } });
});

it('tells the state only of own listings', async () => {
  api.mockResolvedValue(Response.json({ ...listing, owner: null }));
  expect((await stateOf(await post({}), context)).status).toBe(404);
});

it('asks for an upload address for listings only; a session that is over ends here', async () => {
  const file = { contentType: 'image/webp', bytes: 1000, sha256: 'a'.repeat(64) };
  api.mockResolvedValueOnce(Response.json({ mediaId: id(3) }));
  await uploadUrl(await post(file), undefined);
  expect(JSON.parse(api.mock.calls[0]?.[1].body as string)).toEqual({ ...file, kind: 'listing' });

  api.mockResolvedValue(
    Response.json({ error: { code: 'UNAUTHENTICATED', message: 'x' } }, { status: 401 }),
  );
  const over = await uploadUrl(await post(file), undefined);
  expect(over.status).toBe(401);
  expect(over.cookies.get(SESSION_COOKIE)?.value).toBe('');
});
