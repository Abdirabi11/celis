import { afterEach, describe, expect, it, vi } from 'vitest';

import { IDLE_LIMIT_MS } from '@/lib/idle';
import { cookiesOf, makeSession, reader } from '@/test/session';

import {
  readSeen,
  readSession,
  SEEN_COOKIE,
  SESSION_COOKIE,
  stateOf,
  writeSession,
} from './session';

afterEach(() => {
  vi.useRealTimers();
});

describe('session cookies', () => {
  it('come back as they were, and show nothing', async () => {
    const session = makeSession();
    const jar = await cookiesOf(session, 1_900_000_000_000);
    expect(await readSession(reader(jar))).toEqual(session);
    expect(await readSeen(reader(jar), session)).toBe(1_900_000_000_000);
    expect(jar.get(SESSION_COOKIE)).not.toContain('access-1');
  });

  it('are httpOnly, Secure and SameSite=strict', async () => {
    const set = vi.fn();
    await writeSession({ set }, makeSession());
    expect(set).toHaveBeenCalledWith('__Host-celis_staff', expect.any(String), {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
    });
  });

  it('are refused when changed, swapped or from another session', async () => {
    const session = makeSession();
    const jar = await cookiesOf(session);
    const sealed = jar.get(SESSION_COOKIE) ?? '';
    const seen = jar.get(SEEN_COOKIE) ?? '';
    const [header, , iv, text, tag] = sealed.split('.');
    const changed = [
      header,
      '',
      iv,
      `${text?.startsWith('A') ? 'B' : 'A'}${text?.slice(1) ?? ''}`,
      tag,
    ];
    for (const value of [changed.join('.'), seen, 'nonsense', '']) {
      expect(await readSession(reader(new Map([[SESSION_COOKIE, value]])))).toBeNull();
    }
    const other = makeSession({ id: '019b0000-0000-7000-8000-000000000002' });
    expect(await readSeen(reader(jar), other)).toBeNull();
    expect(await readSeen(reader(new Map([[SEEN_COOKIE, sealed]])), session)).toBeNull();
  });
});

describe('stateOf', () => {
  const now = Date.now();
  it.each([
    ['none', null, now],
    ['ready', makeSession(), now],
    ['ready', makeSession(), now - IDLE_LIMIT_MS + 1],
    ['idle', makeSession(), now - IDLE_LIMIT_MS],
    ['idle', makeSession(), null],
    ['two-factor', makeSession({ twoFactorUntil: null }), now],
    ['two-factor', makeSession({ twoFactorUntil: now }), now],
    ['idle', makeSession({ twoFactorUntil: null }), null],
  ])('%s', (state, session, seenAt) => {
    expect(stateOf(session, seenAt, now)).toBe(state);
  });
});
