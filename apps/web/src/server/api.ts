import { ApiError, createClient } from '@celis/api-client';
import type { CelisClient } from '@celis/api-client';

import { getConfig } from './config';

import type { Session } from './session';

/** Calls the Celis API for one browser, or for a page that is the same for everybody. Tokens stay on
 * this side. */
export function createApi(options: {
  /** Needed for signing in, not for reading what is public. */
  deviceId?: string;
  /** X-Forwarded-For of the request: the API limits by the address of the person. */
  forwardedFor?: string | null | undefined;
  accessToken?: string;
  /** Seconds that everybody may get the same answer. Only for what is public. */
  keepFor?: number | undefined;
}): CelisClient {
  const { deviceId, forwardedFor, accessToken, keepFor } = options;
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
      return fetch(url, {
        ...init,
        headers,
        redirect: 'error',
        ...(keepFor === undefined ? { cache: 'no-store' } : { next: { revalidate: keepFor } }),
      });
    },
  });
}

type Refreshes = Map<string, Promise<Session | null>>;
/** On globalThis, because the development server loads this file again after each change. */
const store = globalThis as { celisWebRefreshes?: Refreshes };
const refreshes = (store.celisWebRefreshes ??= new Map() as Refreshes);
/**
 * Requests that left the browser with the old cookie still get the new tokens. Long, because the
 * answer with the new cookie may get lost on a bad connection: without them the API would take the
 * next request for a stolen token and sign the person out.
 */
const KEEP_REFRESHED_MS = 15 * 60 * 1000;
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
  return refresh.then((renewed) =>
    // Kept from earlier, and over as well by now.
    renewed && renewed.accessExpiresAt <= Date.now()
      ? freshSession(renewed, forwardedFor)
      : renewed,
  );
}

async function refreshSession(
  { deviceId, refreshToken }: Session,
  forwardedFor: string | null,
): Promise<Session | null> {
  try {
    const tokens = await createApi({ deviceId, forwardedFor }).request('POST /v1/auth/refresh', {
      body: { refreshToken, deviceId },
    });
    return toSession(deviceId, tokens);
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return null;
    throw error;
  }
}

export const toSession = (
  deviceId: string,
  tokens: {
    accessToken: string;
    accessTokenExpiresIn: number;
    refreshToken: string;
    refreshTokenExpiresAt: string;
  },
): Session => ({
  deviceId,
  accessToken: tokens.accessToken,
  accessExpiresAt: Date.now() + tokens.accessTokenExpiresIn * 1000,
  refreshToken: tokens.refreshToken,
  refreshExpiresAt: Date.parse(tokens.refreshTokenExpiresAt),
});

/** For the log: no tokens, no personal data. */
export function describeError(error: unknown): Record<string, unknown> {
  if (error instanceof ApiError) {
    const { status, code, requestId } = error;
    return { status, code, requestId };
  }
  return error instanceof Error ? { name: error.name, message: error.message } : {};
}
