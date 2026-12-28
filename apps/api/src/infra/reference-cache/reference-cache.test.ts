import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { describe, expect, it, vi } from 'vitest';

import { createCachedBody, etagMatches, negotiateEncoding } from './http-cache.js';
import { ReferenceCache } from './reference-cache.js';

import type { Redis } from 'ioredis';

/** Just the commands the cache uses. */
function fakeRedis() {
  const hashes = new Map<string, Record<string, Buffer>>();
  const counters = new Map<string, number>();
  const redis = {
    get: (key: string) => Promise.resolve(counters.get(key)?.toString() ?? null),
    incr: (key: string) => {
      counters.set(key, (counters.get(key) ?? 0) + 1);
      return Promise.resolve(counters.get(key));
    },
    hmgetBuffer: (key: string, ...fields: string[]) =>
      Promise.resolve(fields.map((field) => hashes.get(key)?.[field] ?? null)),
    multi: () => {
      const chain = {
        hset: (key: string, value: Record<string, Buffer | string>) => {
          hashes.set(
            key,
            Object.fromEntries(Object.entries(value).map(([k, v]) => [k, Buffer.from(v)])),
          );
          return chain;
        },
        expire: () => chain,
        exec: () => Promise.resolve([]),
      };
      return chain;
    },
  };
  return redis as unknown as Redis;
}

describe('createCachedBody', () => {
  it('compresses the same JSON and derives the tag from the content', async () => {
    const body = await createCachedBody({ a: 1 });
    expect(body.json.toString()).toBe('{"a":1}');
    expect(gunzipSync(body.gzip)).toEqual(body.json);
    expect(brotliDecompressSync(body.br)).toEqual(body.json);
    expect((await createCachedBody({ a: 1 })).etag).toBe(body.etag);
    expect((await createCachedBody({ a: 2 })).etag).not.toBe(body.etag);
  });
});

describe('etagMatches', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['W/"abc"', true],
    ['"abc"', true],
    ['"x", W/"abc"', true],
    ['*', true],
    ['W/"abcd"', false],
  ])('%j → %s', (header, expected) => {
    expect(etagMatches(header, 'W/"abc"')).toBe(expected);
  });
});

describe('negotiateEncoding', () => {
  it.each([
    [undefined, null],
    ['identity', null],
    ['gzip', 'gzip'],
    ['gzip, deflate, br', 'br'],
    ['br;q=0, GZIP;q=0.5', 'gzip'],
    ['gzip;q=0.0', null],
  ])('%j → %s', (header, expected) => {
    expect(negotiateEncoding(header)).toBe(expected);
  });
});

describe('ReferenceCache', () => {
  it('builds once per name and locale, also for simultaneous requests', async () => {
    const cache = new ReferenceCache(fakeRedis());
    const build = vi.fn(() => Promise.resolve({ n: 1 }));
    const [a, b] = await Promise.all([
      cache.get('categories', 'so', build),
      cache.get('categories', 'so', build),
    ]);
    expect(await cache.get('categories', 'so', build)).toEqual(a);
    expect(b).toEqual(a);
    expect(build).toHaveBeenCalledTimes(1);
    await cache.get('categories', 'en', build);
    await cache.get('locations', 'so', build);
    expect(build).toHaveBeenCalledTimes(3);
  });

  it('invalidates every locale of one list only', async () => {
    const cache = new ReferenceCache(fakeRedis());
    const build = vi.fn(() => Promise.resolve({}));
    await cache.get('categories', 'so', build);
    await cache.get('locations', 'so', build);
    await cache.invalidate('categories');
    await cache.get('locations', 'so', build);
    expect(build).toHaveBeenCalledTimes(2);
    await cache.get('categories', 'so', build);
    expect(build).toHaveBeenCalledTimes(3);
  });

  it('never serves a build that started before the change', async () => {
    const cache = new ReferenceCache(fakeRedis());
    let finish: (value: string) => void = () => undefined;
    let started: () => void = () => undefined;
    const hasStarted = new Promise<void>((resolve) => (started = resolve));
    const slow = cache.get('categories', 'so', () => {
      started();
      return new Promise((resolve) => (finish = resolve));
    });
    await hasStarted;
    await cache.invalidate('categories');
    finish('old');
    await slow;
    const after = await cache.get('categories', 'so', () => Promise.resolve('new'));
    expect(after.json.toString()).toBe('"new"');
  });

  it('falls back to building when Redis is down, and does not cache a failure', async () => {
    const down = { get: () => Promise.reject(new Error('down')) } as unknown as Redis;
    const cache = new ReferenceCache(down);
    await expect(
      cache.get('categories', 'so', () => Promise.reject(new Error('db'))),
    ).rejects.toThrow('db');
    const body = await cache.get('categories', 'so', () => Promise.resolve(1));
    expect(body.json.toString()).toBe('1');
  });
});
