import { Logger } from '@nestjs/common';
import { lastValueFrom, NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IdempotencyInterceptor } from './idempotency.interceptor.js';

import type { Claim, IdempotencyRecord, IdempotencyStore } from './idempotency.store.js';
import type { CallHandler, ExecutionContext } from '@nestjs/common';

/** In-memory twin of the Redis store. */
class MemoryStore {
  readonly records = new Map<string, IdempotencyRecord>();
  isDown = false;

  private check() {
    if (this.isDown) throw new Error('ECONNREFUSED');
  }
  find(key: string) {
    this.check();
    return Promise.resolve(this.records.get(key) ?? null);
  }
  claim(key: string, hash: string): Promise<Claim> {
    if (this.isDown) return Promise.reject(new Error('ECONNREFUSED'));
    const record = this.records.get(key);
    if (record) return Promise.resolve({ state: 'taken', record });
    this.records.set(key, { hash, token: 't' });
    return Promise.resolve({ state: 'new', token: 't' });
  }
  finish(key: string, record: IdempotencyRecord) {
    this.check();
    this.records.set(key, record);
    return Promise.resolve();
  }
  release(key: string) {
    this.records.delete(key);
    return Promise.resolve();
  }
}

const store = new MemoryStore();
const interceptor = new IdempotencyInterceptor(store as unknown as IdempotencyStore);
const header = vi.fn();

async function send(body: unknown, handle: CallHandler['handle'], isRepeat = false) {
  const request = { body, idempotency: { storeKey: 'key', ttlSec: 60, isRepeat } };
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ header }) }),
  } as unknown as ExecutionContext;
  return lastValueFrom(await interceptor.intercept(context, { handle }));
}

beforeEach(() => {
  store.records.clear();
  store.isDown = false;
  header.mockClear();
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('IdempotencyInterceptor', () => {
  it('runs the handler once and repeats its response', async () => {
    const handle = vi.fn(() => of({ id: 1 }));
    await expect(send({ a: 1 }, handle)).resolves.toEqual({ id: 1 });
    expect(header).not.toHaveBeenCalled();
    await expect(send({ a: 1 }, handle, true)).resolves.toEqual({ id: 1 });
    expect(header).toHaveBeenCalledWith('idempotency-replayed', 'true');
    expect(handle).toHaveBeenCalledOnce();
  });

  it('refuses the key for another body', async () => {
    await send({ a: 1 }, () => of(1));
    await expect(send({ a: 2 }, () => of(2), true)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('starts again after a failure', async () => {
    const failed = send({}, () => throwError(() => new Error('no')));
    await expect(failed).rejects.toThrow('no');
    await expect(send({}, () => of('yes'))).resolves.toBe('yes');
  });

  it('gives up waiting for a first request that hangs', async () => {
    vi.useFakeTimers();
    void send({}, () => NEVER).catch(() => undefined);
    const handle = vi.fn(() => of(1));
    const second = send({}, handle, true).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await second).toMatchObject({ code: 'IDEMPOTENCY_IN_PROGRESS', status: 409 });
    expect(handle).not.toHaveBeenCalled();
  });

  it('does not run a repeat that no rate limit counted when its first request just failed', async () => {
    const handle = vi.fn(() => of(1));
    await expect(send({}, handle, true)).rejects.toMatchObject({ code: 'IDEMPOTENCY_IN_PROGRESS' });
    expect(handle).not.toHaveBeenCalled();
    expect(store.records.size).toBe(0);
  });

  it('works without Redis', async () => {
    store.isDown = true;
    await expect(send({}, () => of('created'))).resolves.toBe('created');
    // Goes down in the middle: what was done stays done.
    store.isDown = false;
    const late = send({}, () => {
      store.isDown = true;
      return of('created');
    });
    await expect(late).resolves.toBe('created');
  });
});
