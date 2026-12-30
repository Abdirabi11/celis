import { SESSION_COOKIE, writeSession } from '@/server/session';
import type { Session } from '@/server/session';

const DEVICE = '019b0000-0000-7000-8000-000000000001';

export const makeSession = (changes: Partial<Session> = {}): Session => ({
  deviceId: DEVICE,
  accessToken: 'access-1',
  accessExpiresAt: Date.now() + 15 * 60_000,
  refreshToken: 'refresh-1',
  refreshExpiresAt: Date.now() + 30 * 24 * 3600_000,
  ...changes,
});

/** The `cookie` header of a browser with this session. */
export async function cookieOf(session: Session): Promise<string> {
  let value = '';
  await writeSession({ set: (_name, sealed) => (value = sealed) }, session);
  return `${SESSION_COOKIE}=${value}`;
}

/** The answer of POST /v1/auth/refresh and of a sign-in. */
export const tokens = (n: number) => ({
  accessToken: `access-${String(n)}`,
  accessTokenExpiresIn: 900,
  refreshToken: `refresh-${String(n)}`,
  refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 3600_000).toISOString(),
  user: { id: DEVICE },
  isNewUser: true,
});
