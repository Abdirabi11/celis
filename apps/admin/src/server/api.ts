import { ApiError, createClient } from '@celis/api-client';
import type { CelisClient } from '@celis/api-client';

import { getConfig } from './config';

import type { Session } from './session';

/** Calls the Celis API for one browser. Tokens stay on this side. */
export function createApi(options: {
  deviceId: string;
  /** X-Forwarded-For of the request: the API limits and logs by the address of the person. */
  forwardedFor: string | null;
  accessToken?: string;
}): CelisClient {
  const { deviceId, forwardedFor, accessToken } = options;
  return createClient({
    baseUrl: getConfig().apiUrl,
    deviceId: () => deviceId,
    timeoutMs: 10_000,
    ...(accessToken
      ? {
          auth: {
            getAccessToken: () => accessToken,
            // Only the proxy refreshes: pages cannot store new tokens.
            refresh: () => Promise.resolve(null),
          },
        }
      : {}),
    fetch: (url, init) => {
      const headers = new Headers(init.headers);
      if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);
      return fetch(url, { ...init, headers, cache: 'no-store', redirect: 'error' });
    },
  });
}

type Refreshes = Map<string, Promise<Session | null>>;
/** On globalThis, because the development server loads this file again after each change. */
const store = globalThis as { celisRefreshes?: Refreshes };
const refreshes = (store.celisRefreshes ??= new Map() as Refreshes);
/** Requests that left the browser with the old cookie still get the new tokens. */
const KEEP_REFRESHED_MS = 5 * 60 * 1000;
const REFRESH_EARLY_MS = 60 * 1000;

/**
 * The session with an access token that is good for at least another minute; null when it has
 * ended. Throws when the API cannot be reached.
 *
 * The API ends a session when a refresh token is used twice, and a page load is several requests
 * at once. So each token is exchanged once per server process, and all of them get the result.
 */
export function freshSession(
  session: Session,
  forwardedFor: string | null,
): Promise<Session | null> {
  if (session.accessExpiresAt - Date.now() > REFRESH_EARLY_MS) return Promise.resolve(session);
  const key = session.refreshToken;
  let refresh = refreshes.get(key);
  if (!refresh) {
    refresh = refreshSession(session, forwardedFor);
    refreshes.set(key, refresh);
    refresh.then(
      () => setTimeout(() => refreshes.delete(key), KEEP_REFRESHED_MS).unref(),
      () => refreshes.delete(key),
    );
  }
  return refresh;
}

async function refreshSession(
  session: Session,
  forwardedFor: string | null,
): Promise<Session | null> {
  const { deviceId, refreshToken } = session;
  try {
    const tokens = await createApi({ deviceId, forwardedFor }).request('POST /v1/auth/refresh', {
      body: { refreshToken, deviceId },
    });
    const { role, displayName } = tokens.user;
    // No longer staff.
    if (role === 'user' || role === 'pro') return null;
    return {
      ...session,
      ...tokenFields(tokens),
      user: { ...session.user, role, displayName },
    };
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return null;
    throw error;
  }
}

export function tokenFields(tokens: {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}) {
  return {
    accessToken: tokens.accessToken,
    accessExpiresAt: Date.now() + tokens.accessTokenExpiresIn * 1000,
    refreshToken: tokens.refreshToken,
    refreshExpiresAt: Date.parse(tokens.refreshTokenExpiresAt),
  };
}

/** Ends the session in the API. Never throws: the cookies are deleted in any case. */
export async function revokeSession(session: Session, forwardedFor: string | null): Promise<void> {
  try {
    const current = await freshSession(session, forwardedFor);
    if (!current) return;
    const { deviceId, accessToken } = current;
    await createApi({ deviceId, forwardedFor, accessToken }).request('POST /v1/auth/logout');
  } catch (error) {
    console.error('A staff session could not be revoked in the API', describeError(error));
  }
}

/** For the log: no tokens, no personal data. */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof ApiError) {
    const { status, code, requestId } = error;
    return { status, code, requestId };
  }
  return error instanceof Error ? { name: error.name, message: error.message } : {};
}
