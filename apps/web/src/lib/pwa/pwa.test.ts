import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { askLater, countVisit } from './install';
import { CACHES } from './names';
import { WORKER_SCRIPT } from './worker';

const ORIGIN = 'https://celis.test';
const HOUR = 3600_000;

/** As much of the Cache API as the worker uses. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, Response>>();
  readonly #url = (key: string | { url: string }) =>
    new URL(typeof key === 'string' ? key : key.url, ORIGIN).href;
  open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, Response>();
    this.stores.set(name, store);
    return Promise.resolve({
      match: (key: string) => Promise.resolve(store.get(this.#url(key))?.clone()),
      put: (key: string, response: Response) => {
        store.set(this.#url(key), response);
        return Promise.resolve();
      },
      delete: (key: string | { url: string }) => Promise.resolve(store.delete(this.#url(key))),
      keys: () => Promise.resolve([...store.keys()].map((url) => ({ url }))),
    });
  }
  match(key: string) {
    const all = [...this.stores.values()].map((store) => store.get(this.#url(key)));
    return Promise.resolve(all.find(Boolean)?.clone());
  }
  delete = (name: string) => Promise.resolve(this.stores.delete(name));
  keys = () => Promise.resolve([...this.stores.keys()]);
  has = (name: string, path: string) => this.stores.get(name)?.has(ORIGIN + path) ?? false;
}

const network = vi.fn<(request: string | { url: string }) => Promise<Response>>();
let caches: FakeCaches;
let listeners: Map<string, (event: object) => void>;
let openPages: { url: string }[];

beforeEach(() => {
  caches = new FakeCaches();
  listeners = new Map();
  openPages = [];
  const scope = {
    location: { origin: ORIGIN },
    caches,
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve(openPages) },
    skipWaiting: () => Promise.resolve(),
    addEventListener: (type: string, listener: (event: object) => void) =>
      listeners.set(type, listener),
  };
  network.mockImplementation((request) => {
    const url = new URL(typeof request === 'string' ? request : request.url, ORIGIN);
    return Promise.resolve(
      new Response(`${url.pathname} <script src="/_next/static/chunks/a.js">`, {
        headers: { date: new Date().toUTCString() },
      }),
    );
  });
  // As text, like in the browser: using anything from outside the function fails here.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const start = new Function('self', 'fetch', WORKER_SCRIPT) as (...scope: unknown[]) => void;
  start(scope, network);
});
afterEach(() => {
  network.mockReset();
  vi.useRealTimers();
});

/** Runs an event to its end. Returns the answer, or undefined when the worker leaves it alone. */
async function run(type: string, request?: object): Promise<Response | undefined> {
  const work: Promise<unknown>[] = [];
  let answer: Promise<Response> | undefined;
  listeners.get(type)?.({
    request,
    waitUntil: (one: Promise<unknown>) => work.push(one),
    respondWith: (one: Promise<Response>) => (answer = one),
  });
  const response = await answer;
  for (const one of work) await one;
  return response;
}
const request = (path: string, { method = 'GET', mode = 'cors', headers = {} } = {}) => ({
  url: new URL(path, ORIGIN).href,
  method,
  mode,
  headers: new Headers(headers),
});
const visit = (path: string) => run('fetch', request(path, { mode: 'navigate' }));
const offline = () => network.mockRejectedValue(new TypeError('Failed to fetch'));

describe('service worker', () => {
  it('keeps the offline page of the open language, with its files, and removes old versions', async () => {
    openPages = [{ url: `${ORIGIN}/ar` }];
    await caches.open('celis-pages-v0');
    await caches.open('of-something-else');
    await run('install');
    expect(caches.has(CACHES.pages, '/ar/offline')).toBe(true);
    expect(caches.has(CACHES.assets, '/_next/static/chunks/a.js')).toBe(true);
    await run('activate');
    expect([...caches.stores.keys()].sort()).toEqual(
      [CACHES.assets, CACHES.pages, 'of-something-else'].sort(),
    );
    // The page that was open already.
    expect(caches.has(CACHES.pages, '/ar')).toBe(true);
  });

  it('shows the copy of a list without a connection, and the offline page for the rest', async () => {
    const paths = [
      '/en',
      '/en/search?q=tv',
      '/en/mogadishu/cars',
      '/en/listing/tv-1',
      '/en/account',
    ];
    for (const path of paths) await visit(path);
    offline();
    for (const path of paths.slice(0, 3)) {
      expect(await (await visit(path))?.text(), path).toContain(new URL(path, ORIGIN).pathname);
    }
    for (const path of ['/en/listing/tv-1', '/en/account', '/en/search?q=other']) {
      expect(await (await visit(path))?.text(), path).toContain('/en/offline');
    }
  });

  it('never keeps errors', async () => {
    network.mockResolvedValue(new Response('', { status: 500 }));
    expect((await visit('/en'))?.status).toBe(500);
    expect(caches.has(CACHES.pages, '/en')).toBe(false);
  });

  it.each(['/api/auth/logout', '/api/auth/otp/verify', '/api/account/delete'])(
    'forgets the pages of the account after %s',
    async (path) => {
      await visit('/en/me/favorites');
      expect(caches.has(CACHES.account, '/en/me/favorites')).toBe(true);
      await run('fetch', request('/api/account/profile', { method: 'POST' }));
      expect(caches.stores.has(CACHES.account)).toBe(true);
      await run('fetch', request(path, { method: 'POST' }));
      expect(caches.stores.has(CACHES.account)).toBe(false);
    },
  );

  it('forgets them when the session is over', async () => {
    await visit('/en/me/favorites');
    network.mockResolvedValue({ ok: false, type: 'opaqueredirect' } as Response);
    await visit('/en/me/favorites');
    expect(caches.stores.has(CACHES.account)).toBe(false);
  });

  it('renews a copy while people move through the app, but not each time', async () => {
    const move = () => run('fetch', request('/en?_rsc=x1', { headers: { rsc: '1' } }));
    const loads = () => network.mock.calls.filter(([url]) => url === `${ORIGIN}/en`).length;
    expect(await move()).toBeUndefined();
    await move();
    expect(loads()).toBe(1);
    vi.useFakeTimers({ now: Date.now() + HOUR });
    await move();
    expect(loads()).toBe(2);
  });

  it('files with a hash come from the network once; other sites are left alone', async () => {
    const file = request('/_next/static/chunks/b.js');
    await run('fetch', file);
    offline();
    expect((await run('fetch', file))?.ok).toBe(true);
    expect(await run('fetch', request('https://media.test/1/card.webp'))).toBeUndefined();
    expect(await run('fetch', request('/api/listings?locale=en'))).toBeUndefined();
  });

  it('keeps a limited number of pages, and always the offline page', async () => {
    for (let i = 0; i < 20; i++) await visit(`/en/search?q=${String(i)}`);
    const kept = [...(caches.stores.get(CACHES.pages)?.keys() ?? [])];
    expect(kept).toHaveLength(13);
    expect(kept).toContain(`${ORIGIN}/en/offline`);
    expect(kept).toContain(`${ORIGIN}/en/search?q=19`);
  });
});

describe('the offer to install', () => {
  const storage = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    } as Storage;
  };
  it('comes at the second visit, not at the second page', () => {
    const own = storage();
    const start = Date.now();
    expect(countVisit(own, start)).toBe(false);
    expect(countVisit(own, start + 60_000)).toBe(false);
    expect(countVisit(own, start + HOUR)).toBe(true);
  });
  it('waits for three months after "not now"', () => {
    const own = storage();
    const start = Date.now();
    countVisit(own, start);
    countVisit(own, start + HOUR);
    askLater(own, start + HOUR);
    expect(countVisit(own, start + 24 * HOUR)).toBe(false);
    expect(countVisit(own, start + 100 * 24 * HOUR)).toBe(true);
  });
});
