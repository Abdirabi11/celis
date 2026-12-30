import { ApiError } from '@celis/api-client';
import type { ResponseOf } from '@celis/api-client';
import { STAFF_ROLES } from '@celis/contracts';
import type { StaffRole } from '@celis/contracts';

import { createApi, tokenFields } from './api';
import { RouteError } from './route';
import { deviceIdOf, writeSeen, writeSession } from './session';

import type { Session } from './session';
import type { NextRequest, NextResponse } from 'next/server';

type SignIn = ResponseOf<'POST /v1/auth/otp/verify'>;

/** An API client for somebody who is not signed in, with the device ID of this browser. */
export function visitorApi(request: NextRequest, response: NextResponse) {
  const deviceId = deviceIdOf({
    get: (name) => request.cookies.get(name),
    set: (name, value, options) => response.cookies.set(name, value, options),
  });
  const forwardedFor = request.headers.get('x-forwarded-for');
  return { deviceId, forwardedFor, api: createApi({ deviceId, forwardedFor }) };
}

const isStaffRole = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

/**
 * After the first factor: stores the session, still without the second one.
 * `verify` never sends consent, so an unknown number does not become a new account.
 */
export async function startSession(
  request: NextRequest,
  response: NextResponse,
  verify: (visitor: ReturnType<typeof visitorApi>) => Promise<SignIn>,
): Promise<void> {
  const visitor = visitorApi(request, response);
  const { deviceId, forwardedFor } = visitor;
  let signIn: SignIn;
  try {
    signIn = await verify(visitor);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'CONSENT_REQUIRED') {
      throw new RouteError(403, 'NOT_STAFF');
    }
    throw error;
  }
  const api = createApi({ deviceId, forwardedFor, accessToken: signIn.accessToken });
  const { id, displayName, role } = signIn.user;
  try {
    if (!isStaffRole(role)) throw new RouteError(403, 'NOT_STAFF');
    const setupUrl = await startTwoFactorSetup(api);
    const session: Session = {
      id: crypto.randomUUID(),
      deviceId,
      ...tokenFields(signIn),
      user: { id, displayName, role },
      twoFactorUntil: null,
      ...(setupUrl ? { setupUrl } : {}),
    };
    await writeSession(response.cookies, session);
    await writeSeen(response.cookies, session);
  } catch (error) {
    // Nobody will use these tokens.
    await api.request('POST /v1/auth/logout').catch(() => undefined);
    throw error;
  }
}

/** The address for the QR code, or nothing when the authenticator app is already set up. */
async function startTwoFactorSetup(api: ReturnType<typeof createApi>) {
  try {
    return (await api.request('POST /v1/admin/2fa/setup')).otpauthUrl;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'CONFLICT') return undefined;
    throw error;
  }
}
