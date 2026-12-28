import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConsoleSmsProvider } from './providers/console.provider.js';
import { SmsSendError } from './sms-provider.js';
import { SMS_ROUTES, SmsDeliveryError, SmsRouter } from './sms-router.js';

import type { OtpProvider, SmsMeta, SmsProviderName, SmsSendResult } from './sms-provider.js';

const TO = '+252612345678';
const META = { purpose: 'otp', reference: 'otp-1', operator: 'hormuud' } as const;

type Behaviour = 'ok' | 'fail' | 'hang' | 'throw-raw';

function fakeProvider(name: SmsProviderName, behaviour: Behaviour) {
  const calls: { to: string; meta: SmsMeta }[] = [];
  const provider: OtpProvider = {
    name,
    send(to, _message, meta): Promise<SmsSendResult> {
      calls.push({ to, meta });
      switch (behaviour) {
        case 'ok':
          return Promise.resolve({ providerMessageId: `${name}-id`, status: 'accepted' });
        case 'fail':
          return Promise.reject(new SmsSendError(name, 'HTTP 500', { httpStatus: 500 }));
        case 'throw-raw':
          return Promise.reject(new Error(`echo ${TO} your code is 123456`));
        case 'hang':
          return new Promise(() => undefined);
      }
    },
    parseDeliveryReport: () => [],
  };
  return { provider, calls };
}

describe('SmsRouter routing', () => {
  it('sends Hormuud numbers through Hormuud first', async () => {
    const hormuud = fakeProvider('hormuud', 'ok');
    const telesom = fakeProvider('telesom', 'ok');
    const router = new SmsRouter([telesom.provider, hormuud.provider], { timeoutMs: 1000 });
    const result = await router.send(TO, 'hi', META);
    expect(result).toEqual({
      provider: 'hormuud',
      providerMessageId: 'hormuud-id',
      status: 'accepted',
      failedAttempts: [],
    });
    expect(telesom.calls).toHaveLength(0);
  });

  it('sends Telesom numbers through Telesom first', async () => {
    const hormuud = fakeProvider('hormuud', 'ok');
    const telesom = fakeProvider('telesom', 'ok');
    const router = new SmsRouter([hormuud.provider, telesom.provider], { timeoutMs: 1000 });
    const result = await router.send('+252631234567', 'hi', { ...META, operator: 'telesom' });
    expect(result.provider).toBe('telesom');
  });

  it('only uses the aggregator for international numbers', () => {
    const router = new SmsRouter(
      [fakeProvider('hormuud', 'ok').provider, fakeProvider('aggregator', 'ok').provider],
      { timeoutMs: 1000 },
    );
    expect(router.routeFor('international').map((p) => p.name)).toEqual(['aggregator']);
  });

  it('skips providers that are not configured', () => {
    const router = new SmsRouter([fakeProvider('aggregator', 'ok').provider], { timeoutMs: 1000 });
    expect(router.routeFor('telesom').map((p) => p.name)).toEqual(['aggregator']);
    expect(router.enabledProviders).toEqual(['aggregator']);
  });

  it('has a route for every operator, each starting with a real gateway', () => {
    for (const route of Object.values(SMS_ROUTES)) {
      expect(route.length).toBeGreaterThan(0);
      expect(route).not.toContain('console');
    }
  });
});

describe('SmsRouter fallback', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('falls back on error and records the failed provider', async () => {
    const router = new SmsRouter(
      [fakeProvider('hormuud', 'fail').provider, fakeProvider('aggregator', 'ok').provider],
      { timeoutMs: 3000 },
    );
    const result = await router.send(TO, 'hi', META);
    expect(result.provider).toBe('aggregator');
    expect(result.failedAttempts).toEqual([{ provider: 'hormuud', error: 'HTTP 500' }]);
  });

  it('falls back after the 3 s timeout and aborts the slow request', async () => {
    const slow = fakeProvider('hormuud', 'hang');
    const router = new SmsRouter([slow.provider, fakeProvider('aggregator', 'ok').provider], {
      timeoutMs: 3000,
    });
    const pending = router.send(TO, 'hi', META);
    await vi.advanceTimersByTimeAsync(2999);
    expect(slow.calls[0]?.meta.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.provider).toBe('aggregator');
    expect(result.failedAttempts).toEqual([
      { provider: 'hormuud', error: 'timed out after 3000 ms' },
    ]);
    expect(slow.calls[0]?.meta.signal?.aborted).toBe(true);
  });

  it('throws SmsDeliveryError when every provider fails', async () => {
    const router = new SmsRouter(
      [
        fakeProvider('hormuud', 'fail').provider,
        fakeProvider('aggregator', 'fail').provider,
        fakeProvider('telesom', 'fail').provider,
      ],
      { timeoutMs: 3000 },
    );
    const error = await router.send(TO, 'hi', META).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SmsDeliveryError);
    expect((error as SmsDeliveryError).attempts.map((a) => a.provider)).toEqual([
      'hormuud',
      'aggregator',
      'telesom',
    ]);
  });

  it('throws SmsDeliveryError when nothing is configured', async () => {
    const router = new SmsRouter([], { timeoutMs: 3000 });
    await expect(router.send(TO, 'hi', META)).rejects.toThrow('No SMS provider is configured');
  });

  it('never copies unknown error messages (which may echo the number or code)', async () => {
    const router = new SmsRouter([fakeProvider('hormuud', 'throw-raw').provider], {
      timeoutMs: 3000,
    });
    const error = (await router.send(TO, 'hi', META).catch((e: unknown) => e)) as Error;
    expect(error.message).not.toContain('123456');
    expect(error.message).not.toContain('612345678');
  });
});

describe('console provider', () => {
  it('takes every message when enabled, and no real provider is called', async () => {
    const hormuud = fakeProvider('hormuud', 'ok');
    const consoleProvider = new ConsoleSmsProvider('test');
    const router = new SmsRouter([hormuud.provider], { timeoutMs: 1000, console: consoleProvider });
    const result = await router.send(TO, 'Celis: your code is 123456', META);
    expect(result.provider).toBe('console');
    expect(hormuud.calls).toHaveLength(0);
    expect(consoleProvider.lastTo(TO)?.message).toContain('123456');
    expect(router.enabledProviders).toEqual(['console']);
  });

  it('refuses to load in production', () => {
    expect(() => new ConsoleSmsProvider('production')).toThrow('must not be used in production');
  });

  it('prints only when given a printer (development)', async () => {
    const lines: string[] = [];
    const provider = new ConsoleSmsProvider('development', (line) => lines.push(line));
    await provider.send(TO, 'code 1', META);
    expect(lines).toEqual([`[sms:console] to ${TO}: code 1`]);
    const silent = new ConsoleSmsProvider('test');
    await silent.send(TO, 'code 2', META);
    expect(silent.outbox).toHaveLength(1);
    silent.clear();
    expect(silent.outbox).toHaveLength(0);
  });
});
