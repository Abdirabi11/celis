import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client';

import { createQueryClient, forgetPrivateData, persistOptions, PRIVATE } from './query';
import { clearTokens, saveTokens } from './session';
import { storage } from './storage';

const persist = { persist: true };

/** What a new start of the app finds on the phone. */
async function restart(client: ReturnType<typeof createQueryClient>) {
  const saved = persistQueryClientSave({ queryClient: client, ...persistOptions });
  // The persister writes at most once a second, and remembers the clock of the test before.
  await jest.advanceTimersByTimeAsync(10_000);
  await saved;
  const next = createQueryClient();
  await persistQueryClientRestore({ queryClient: next, ...persistOptions });
  return next;
}

beforeEach(() => {
  jest.useFakeTimers();
  storage.clearAll();
});
afterEach(() => {
  jest.useRealTimers();
});

test('keeps marked answers over a restart, and of a list the first page', async () => {
  const client = createQueryClient();
  await client.query({ queryKey: ['categories'], queryFn: () => ['cars'], meta: persist });
  await client.query({ queryKey: ['health'], queryFn: () => 'ok' });
  await client.infiniteQuery({
    queryKey: ['feed'],
    queryFn: ({ pageParam }) => `page ${String(pageParam)}`,
    initialPageParam: 1,
    getNextPageParam: (_page, pages) => pages.length + 1,
    pages: 3,
    meta: persist,
  });

  const next = await restart(client);
  expect(next.getQueryData(['categories'])).toEqual(['cars']);
  expect(next.getQueryData(['health'])).toBeUndefined();
  expect(next.getQueryData(['feed'])).toEqual({ pages: ['page 1'], pageParams: [1] });
  // The open app still has all of it.
  expect(client.getQueryData(['feed'])).toMatchObject({ pageParams: [1, 2, 3] });
});

test('of the listings, only the saved ones stay on the phone', async () => {
  const client = createQueryClient();
  const open = (id: string, viewer: object | null) =>
    client.query({
      queryKey: [PRIVATE, 'listing', id],
      queryFn: () => ({ id, viewer }),
      meta: { persist: 'favorites' },
    });
  await open('saved', { isFavorite: true });
  await open('other', { isFavorite: false });
  await open('anonymous', null);
  const next = await restart(client);
  expect(next.getQueryData([PRIVATE, 'listing', 'saved'])).toMatchObject({ id: 'saved' });
  expect(next.getQueryData([PRIVATE, 'listing', 'other'])).toBeUndefined();
  expect(next.getQueryData([PRIVATE, 'listing', 'anonymous'])).toBeUndefined();
});

// After the others: it turns the clock forward, and the persister remembers when it last wrote.
test('throws copies away after a week', async () => {
  const client = createQueryClient();
  await client.query({ queryKey: ['categories'], queryFn: () => ['cars'], meta: persist });
  await restart(client);
  jest.setSystemTime(Date.now() + 8 * 24 * 60 * 60 * 1000);
  const late = createQueryClient();
  await persistQueryClientRestore({ queryClient: late, ...persistOptions });
  expect(late.getQueryData(['categories'])).toBeUndefined();
});

test('signing out removes what belongs to the user, and nothing else', async () => {
  await saveTokens({ accessToken: 'a', refreshToken: 'r' });
  const client = createQueryClient();
  client.setQueryData([PRIVATE, 'favorites'], ['tv']);
  client.setQueryData(['categories'], ['cars']);
  const stop = forgetPrivateData(client);
  expect(client.getQueryData([PRIVATE, 'favorites'])).toEqual(['tv']);

  await clearTokens();
  expect(client.getQueryData([PRIVATE, 'favorites'])).toBeUndefined();
  expect(client.getQueryData(['categories'])).toEqual(['cars']);
  stop();
});

test('after signing in, an open listing asks again', async () => {
  await clearTokens();
  const client = createQueryClient();
  const stop = forgetPrivateData(client);
  client.setQueryData([PRIVATE, 'listing', '1'], { viewer: null });
  await saveTokens({ accessToken: 'a', refreshToken: 'r' });
  expect(client.getQueryState([PRIVATE, 'listing', '1'])?.isInvalidated).toBe(true);
  stop();
});
