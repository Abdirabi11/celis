import type { CookieWriter, Session } from '@/server/session';
import { writeSeen, writeSession } from '@/server/session';

const ID = '019b0000-0000-7000-8000-000000000001';

/** A signed-in admin with fresh tokens. */
export const makeSession = (changes: Partial<Session> = {}): Session => ({
  id: ID,
  deviceId: ID,
  accessToken: 'access-1',
  accessExpiresAt: Date.now() + 15 * 60_000,
  refreshToken: 'refresh-1',
  refreshExpiresAt: Date.now() + 30 * 24 * 3600_000,
  user: { id: ID, displayName: 'Amina', role: 'admin' },
  twoFactorUntil: Date.now() + 12 * 3600_000,
  ...changes,
});

/** What the browser stores for this session. */
export async function cookiesOf(
  session: Session,
  seenAt = Date.now(),
): Promise<Map<string, string>> {
  const jar = new Map<string, string>();
  const writer: CookieWriter = { set: (name, value) => jar.set(name, value) };
  await writeSession(writer, session);
  await writeSeen(writer, session, seenAt);
  return jar;
}

export const reader = (jar: Map<string, string>) => ({
  get: (name: string) => {
    const value = jar.get(name);
    return value === undefined ? undefined : { value };
  },
});
