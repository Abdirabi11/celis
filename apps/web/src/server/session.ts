// The tokens live in one encrypted cookie. The browser stores it but no script can read it
// (httpOnly), and without SESSION_SECRET its content is unreadable too.
import { EncryptJWT, jwtDecrypt } from 'jose';
import { z } from 'zod';

import { getConfig } from './config';

// Browsers accept `__Host-` only with Secure, Path=/ and no Domain: no other site or subdomain
// can set them.
export const SESSION_COOKIE = '__Host-celis_session';
/** The API's device ID. Survives signing out. */
export const DEVICE_COOKIE = '__Host-celis_device';

const SessionSchema = z.object({
  deviceId: z.uuid(),
  accessToken: z.string(),
  /** Milliseconds, like Date.now(). */
  accessExpiresAt: z.number(),
  refreshToken: z.string(),
  refreshExpiresAt: z.number(),
});
export type Session = z.infer<typeof SessionSchema>;

/** What NextRequest.cookies and next/headers cookies() have in common. */
export interface CookieReader {
  get: (name: string) => { value: string } | undefined;
}
interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
}
export interface CookieWriter {
  set: (name: string, value: string, options: CookieOptions) => unknown;
}

/** Lax, not strict: people come from links in WhatsApp and should be signed in. Changes check the
 * origin as well (route.ts). */
const COOKIE = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

export async function readSession(cookies: CookieReader): Promise<Session | null> {
  const value = cookies.get(SESSION_COOKIE)?.value;
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, getConfig().sessionKey, {
      audience: SESSION_COOKIE,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    });
    return SessionSchema.safeParse(payload).data ?? null;
  } catch {
    return null; // Changed, expired, or made with another secret.
  }
}

export async function writeSession(cookies: CookieWriter, session: Session): Promise<void> {
  const value = await new EncryptJWT({ ...session })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setAudience(SESSION_COOKIE)
    .setExpirationTime(Math.floor(session.refreshExpiresAt / 1000))
    .encrypt(getConfig().sessionKey);
  const maxAge = Math.max(0, Math.floor((session.refreshExpiresAt - Date.now()) / 1000));
  cookies.set(SESSION_COOKIE, value, { ...COOKIE, maxAge });
}

export function clearSession(cookies: CookieWriter): void {
  cookies.set(SESSION_COOKIE, '', { ...COOKIE, maxAge: 0 });
}

/** The device ID of this browser. The first time a new one, which is stored. */
export function deviceIdOf(cookies: CookieReader & CookieWriter): string {
  const known = z.uuid().safeParse(cookies.get(DEVICE_COOKIE)?.value).data;
  if (known) return known;
  const deviceId = crypto.randomUUID();
  cookies.set(DEVICE_COOKIE, deviceId, { ...COOKIE, maxAge: 365 * 24 * 3600 });
  return deviceId;
}
