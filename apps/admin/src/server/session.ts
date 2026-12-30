// The staff session lives in encrypted cookies. The browser stores them but no script can read
// them (httpOnly), and without SESSION_SECRET their content is unreadable too.
import { EncryptJWT, jwtDecrypt } from 'jose';
import { z } from 'zod';

import { STAFF_ROLES } from '@celis/contracts';

import { IDLE_LIMIT_MS } from '@/lib/idle';

import { getConfig } from './config';

// Browsers accept `__Host-` only with Secure, Path=/ and no Domain: no other site or subdomain
// can set them.
export const SESSION_COOKIE = '__Host-celis_staff';
/** When the staff member was last active. Apart, because every answer writes it: an answer that
 * arrives late must not bring back old tokens. */
export const SEEN_COOKIE = '__Host-celis_staff_seen';
/** The API's device ID. Survives signing out. */
export const DEVICE_COOKIE = '__Host-celis_staff_device';

const SessionSchema = z.object({
  id: z.uuid(),
  deviceId: z.uuid(),
  accessToken: z.string(),
  /** Milliseconds, like Date.now(). */
  accessExpiresAt: z.number(),
  refreshToken: z.string(),
  refreshExpiresAt: z.number(),
  user: z.object({
    id: z.uuid(),
    displayName: z.string().nullable(),
    role: z.enum(STAFF_ROLES),
  }),
  /** null: the second factor is still missing. */
  twoFactorUntil: z.number().nullable(),
  /** otpauth:// address, only while the authenticator app is being set up. */
  setupUrl: z.string().optional(),
});
export type Session = z.infer<typeof SessionSchema>;

/** What NextRequest.cookies and next/headers cookies() have in common. */
export interface CookieReader {
  get: (name: string) => { value: string } | undefined;
}
interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'strict';
  path: string;
  maxAge?: number;
}
export interface CookieWriter {
  set: (name: string, value: string, options: CookieOptions) => unknown;
}

const COOKIE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };

function seal(kind: string, payload: Record<string, unknown>, expiresAt: number): Promise<string> {
  return (
    new EncryptJWT(payload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      // So that one cookie cannot be used in place of another.
      .setAudience(kind)
      .setExpirationTime(Math.floor(expiresAt / 1000))
      .encrypt(getConfig().sessionKey)
  );
}

async function open(kind: string, value: string | undefined): Promise<unknown> {
  if (!value) return null;
  try {
    const { payload } = await jwtDecrypt(value, getConfig().sessionKey, {
      audience: kind,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    });
    return payload;
  } catch {
    return null; // Changed, expired, or made with another secret.
  }
}

export async function readSession(cookies: CookieReader): Promise<Session | null> {
  const payload = await open('session', cookies.get(SESSION_COOKIE)?.value);
  return SessionSchema.safeParse(payload).data ?? null;
}

/** Last activity in this session, or null. */
export async function readSeen(cookies: CookieReader, session: Session): Promise<number | null> {
  const payload = await open('seen', cookies.get(SEEN_COOKIE)?.value);
  const seen = z.object({ sid: z.literal(session.id), at: z.number() }).safeParse(payload);
  return seen.data?.at ?? null;
}

export async function writeSession(cookies: CookieWriter, session: Session): Promise<void> {
  cookies.set(SESSION_COOKIE, await seal('session', session, session.refreshExpiresAt), COOKIE);
}

export async function writeSeen(
  cookies: CookieWriter,
  session: Session,
  now = Date.now(),
): Promise<void> {
  const value = await seal('seen', { sid: session.id, at: now }, now + IDLE_LIMIT_MS);
  cookies.set(SEEN_COOKIE, value, { ...COOKIE, maxAge: IDLE_LIMIT_MS / 1000 });
}

export function clearSession(cookies: CookieWriter): void {
  for (const name of [SESSION_COOKIE, SEEN_COOKIE]) cookies.set(name, '', { ...COOKIE, maxAge: 0 });
}

/** The device ID of this browser. The first time a new one, which is stored. */
export function deviceIdOf(cookies: CookieReader & CookieWriter): string {
  const known = z.uuid().safeParse(cookies.get(DEVICE_COOKIE)?.value).data;
  if (known) return known;
  const deviceId = crypto.randomUUID();
  cookies.set(DEVICE_COOKIE, deviceId, { ...COOKIE, maxAge: 365 * 24 * 3600 });
  return deviceId;
}

export type SessionState = 'none' | 'idle' | 'two-factor' | 'ready';

export function stateOf(
  session: Session | null,
  seenAt: number | null,
  now = Date.now(),
): SessionState {
  if (!session) return 'none';
  if (seenAt === null || now - seenAt >= IDLE_LIMIT_MS) return 'idle';
  if (session.twoFactorUntil === null || now >= session.twoFactorUntil) return 'two-factor';
  return 'ready';
}
