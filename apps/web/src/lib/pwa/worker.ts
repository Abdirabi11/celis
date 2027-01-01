import { CACHES } from './names';

import type { CacheNames } from './names';

/** The parts of a service worker that are used here: TypeScript has its types only without the DOM. */
interface ExtendableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(answer: Promise<Response>): void;
}
export interface WorkerScope {
  readonly location: { readonly origin: string };
  readonly caches: CacheStorage;
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: { includeUncontrolled: boolean }): Promise<readonly { url: string }[]>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
}

/**
 * The service worker: pages from the network, and without one the last copy of home, of a list of
 * listings, or of the saved listings. Categories and places are parts of those pages.
 *
 * Runs as text (WORKER_SCRIPT), so it must not use anything from outside this function.
 */
function serviceWorker(scope: WorkerScope, names: CacheNames) {
  /** Copies of pages older than this are renewed while people move through the app. */
  const RENEW_AFTER_MS = 30 * 60_000;
  const RENEW_OFFLINE_PAGE_AFTER_MS = 7 * 24 * 3600_000;
  const MAX_ASSETS = 150;
  const MAX_PAGES = 12;
  const LOCALE = /^\/(so|en|ar)(?=\/|$)/;

  /** Which copy a page belongs to. null: never kept, e.g. listings, which know who looks. */
  const cacheOf = (pathname: string) => {
    if (!LOCALE.test(pathname)) return null;
    const path = pathname.replace(LOCALE, '');
    if (path === '/me/favorites') return names.account;
    const isPublic =
      /^(\/search|\/safety|\/terms|\/privacy|\/offline)?$/.test(path) ||
      (/^\/[^/]+\/[^/]+$/.test(path) && !/^\/(account|auth|listing|me|u)\//.test(path));
    return isPublic ? names.pages : null;
  };
  const offlinePageOf = (pathname: string) => `/${LOCALE.exec(pathname)?.[1] ?? 'so'}/offline`;
  const isOwnAsset = ({ origin, pathname }: URL) =>
    origin === scope.location.origin && pathname.startsWith('/_next/static/');

  /** The oldest go first: `keys()` has the order in which they came. */
  const trim = async (cache: Cache, max: number, spare?: RegExp) => {
    const keys = (await cache.keys()).filter(({ url }) => !spare?.test(url));
    await Promise.all(
      keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)),
    );
  };

  const keepPage = async (url: string, name: string, response: Response) => {
    const cache = await scope.caches.open(name);
    // Deleted first, so that it counts as new.
    await cache.delete(url);
    await cache.put(url, response);
    await trim(cache, MAX_PAGES, /\/offline$/);
  };

  /** Loads a page for later, with the scripts and styles that it names. */
  const fetchPage = async (url: string, name: string) => {
    const response = await fetch(url, {
      credentials: 'same-origin',
      redirect: 'manual',
    });
    if (!response.ok) {
      // Signed out: what is kept belongs to nobody any more.
      if (name === names.account) await scope.caches.delete(name);
      return;
    }
    const html = await response.clone().text();
    await keepPage(url, name, response);
    const assets = await scope.caches.open(names.assets);
    const wanted = new Set(html.match(/\/_next\/static\/[\w./~-]+\.(?:js|css|woff2)/g));
    await Promise.all(
      [...wanted].map(async (asset) => {
        if (await assets.match(asset)) return;
        // Most often from the browser's own cache.
        const found = await fetch(asset);
        if (found.ok) await assets.put(asset, found);
      }),
    );
  };

  /** Unless there is a young copy, or somebody saves data. */
  const renewPage = async (url: string, name: string, afterMs = RENEW_AFTER_MS) => {
    const { connection } = navigator as { connection?: { saveData?: boolean } };
    if (connection?.saveData) return;
    const copy = await (await scope.caches.open(name)).match(url);
    const age = Date.now() - Date.parse(copy?.headers.get('date') ?? '');
    if (!(age < afterMs)) await fetchPage(url, name);
  };

  const fromNetworkOrCopy = async (event: FetchEvent, url: URL): Promise<Response> => {
    const { request } = event;
    const name = cacheOf(url.pathname);
    try {
      const response = await fetch(request);
      if (name && response.ok) {
        event.waitUntil(keepPage(url.href, name, response.clone()));
        const offlinePage = new URL(offlinePageOf(url.pathname), url).href;
        event.waitUntil(
          renewPage(offlinePage, names.pages, RENEW_OFFLINE_PAGE_AFTER_MS).catch(() => undefined),
        );
      } else if (name === names.account && response.type === 'opaqueredirect') {
        // To the sign-in page.
        event.waitUntil(scope.caches.delete(names.account));
      }
      return response;
    } catch (error) {
      const copy = name && (await (await scope.caches.open(name)).match(url.href));
      const answer = copy ?? (await scope.caches.match(offlinePageOf(url.pathname)));
      if (answer) return answer;
      throw error;
    }
  };

  const fromCacheOrNetwork = async (event: FetchEvent): Promise<Response> => {
    const cache = await scope.caches.open(names.assets);
    const kept = await cache.match(event.request.url);
    if (kept) return kept;
    const response = await fetch(event.request);
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(cache.put(event.request.url, copy).then(() => trim(cache, MAX_ASSETS)));
    }
    return response;
  };

  scope.addEventListener('install', (event) => {
    const prepare = async () => {
      const open = await scope.clients.matchAll({ includeUncontrolled: true });
      const urls = open.map(({ url }) => new URL(url));
      const offline = new Set(urls.map((url) => offlinePageOf(url.pathname)));
      if (offline.size === 0) offline.add('/so/offline');
      await Promise.all(
        [...offline].map((path) =>
          fetchPage(new URL(path, scope.location.origin).href, names.pages),
        ),
      );
      await scope.skipWaiting();
    };
    event.waitUntil(prepare());
  });

  scope.addEventListener('activate', (event) => {
    const start = async () => {
      const known = new Set<string>(Object.values(names));
      const old = (await scope.caches.keys()).filter(
        (name) => name.startsWith('celis-') && !known.has(name),
      );
      await Promise.all(old.map((name) => scope.caches.delete(name)));
      await scope.clients.claim();
      // The page that people came to: it was there before this worker.
      const open = await scope.clients.matchAll({ includeUncontrolled: true });
      await Promise.all(
        open.map(async ({ url }) => {
          const name = cacheOf(new URL(url).pathname);
          if (name) await renewPage(url.split('#')[0] ?? url, name);
        }),
      );
    };
    // Never stops the worker from starting.
    event.waitUntil(start().catch(() => undefined));
  });

  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (url.origin !== scope.location.origin) return;
    if (request.method === 'POST') {
      // Another person may be next.
      if (/^\/api\/(auth\/|account\/delete$)/.test(url.pathname)) {
        event.waitUntil(scope.caches.delete(names.account));
      }
      return;
    }
    if (request.method !== 'GET') return;
    if (isOwnAsset(url)) event.respondWith(fromCacheOrNetwork(event));
    else if (request.mode === 'navigate') event.respondWith(fromNetworkOrCopy(event, url));
    else if (request.headers.get('rsc') === '1' && !request.headers.has('next-router-prefetch')) {
      // Next.js loads only the parts of a page that are new: useless without a connection, when it
      // asks for the whole page instead.
      const name = cacheOf(url.pathname);
      url.searchParams.delete('_rsc');
      if (name) event.waitUntil(renewPage(url.href, name).catch(() => undefined));
    }
  });
}

/** The content of /sw.js. */
export const WORKER_SCRIPT = `(${serviceWorker.toString()})(self, ${JSON.stringify(CACHES)});`;
