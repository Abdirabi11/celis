import { ApiError, NetworkError, toApiError } from './errors.js';
import { IDEMPOTENT_OPERATIONS } from './generated/operations.js';
import { buildUrl } from './url.js';

import type { CallOptions, OperationName, RequestArguments, ResponseOf } from './types.js';

type Awaitable<T> = T | Promise<T>;
type AccessToken = string | null | undefined;

export interface AuthHandler {
  /** The current access token, or nothing when signed out. */
  getAccessToken: () => Awaitable<AccessToken>;
  /**
   * Called when the access token has expired: get new tokens (POST /v1/auth/refresh),
   * store them, and return the new access token, or null when the user has to sign in
   * again. Never called twice at the same time: the API ends the session when a
   * refresh token is used twice.
   */
  refresh: () => Promise<AccessToken>;
}

export interface ClientOptions {
  /** e.g. `https://api.celis.so`, without /v1. */
  baseUrl: string;
  auth?: AuthHandler;
  /** UUID made once per installation or browser profile. Signing in needs it. */
  deviceId?: () => Awaitable<string | null | undefined>;
  /** Of the mobile app, e.g. `android/1.4.0`. Sent as X-App-Version. */
  appVersion?: string;
  /** Default: the global fetch. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Per attempt. Default: 15 seconds, for slow mobile networks. */
  timeoutMs?: number;
  /** Tries in total, for requests that are safe to repeat. Default: 3. */
  maxAttempts?: number;
  /** Pause before the second try; doubles each time. Default: 500 ms. */
  retryDelayMs?: number;
  /** Longest pause. When the API asks for a longer one, the error is thrown. Default: 10 seconds. */
  maxRetryDelayMs?: number;
}

export interface CelisClient {
  /**
   * @example
   * const page = await api.request('GET /v1/listings', { query: { city: 'mogadishu' } });
   * @throws {ApiError} the API answered with an error
   * @throws {NetworkError} there was no answer
   */
  request: <N extends OperationName>(
    operation: N,
    ...args: RequestArguments<N>
  ) => Promise<ResponseOf<N>>;
}

interface AnyOptions extends CallOptions {
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

/** Repeating these changes nothing more than the first request did. */
const SAFE_METHODS = new Set(['GET', 'PUT', 'DELETE']);
const RETRY_STATUSES = new Set([502, 503, 504]);

/** Random enough to be unique; not a secret. React Native has no crypto.randomUUID. */
function randomKey(): string {
  const { crypto } = globalThis as { crypto?: { randomUUID?: () => string } };
  if (crypto?.randomUUID) return crypto.randomUUID();
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

const abortReason = (signal: AbortSignal): Error =>
  signal.reason instanceof Error
    ? signal.reason
    : Object.assign(new Error('Aborted'), { name: 'AbortError' });

function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      if (signal) reject(abortReason(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

export function createClient(options: ClientOptions): CelisClient {
  const {
    baseUrl,
    auth,
    deviceId,
    timeoutMs = 15_000,
    maxAttempts = 3,
    retryDelayMs = 500,
    maxRetryDelayMs = 10_000,
  } = options;
  const send = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init));

  let refreshing: Promise<AccessToken> | undefined;
  /** A token newer than `used`, or nothing. */
  const newToken = async (used: string): Promise<AccessToken> => {
    if (!auth) return null;
    const current = await auth.getAccessToken();
    // Another request has refreshed it in the meantime.
    if (current !== used && !refreshing) return current;
    refreshing ??= auth.refresh().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  };

  /** One HTTP exchange. The body is read here too, so the timeout covers it. */
  async function exchange(url: string, init: RequestInit, signal: AbortSignal | undefined) {
    const throwIfCancelled = () => {
      if (signal?.aborted) throw abortReason(signal);
    };
    throwIfCancelled();
    // AbortSignal.any and .timeout are missing in React Native.
    const controller = new AbortController();
    const abort = () => {
      controller.abort();
    };
    let reason = 'offline' as NetworkError['reason'];
    const timer = setTimeout(() => {
      reason = 'timeout';
      abort();
    }, timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const response = await send(url, { ...init, signal: controller.signal });
      return { response, text: await response.text() };
    } catch (error) {
      throwIfCancelled();
      throw new NetworkError(reason, error);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  async function attempt(url: string, init: RequestInit, signal: AbortSignal | undefined) {
    const { response, text } = await exchange(url, init, signal);
    let body: unknown;
    try {
      body = text === '' ? undefined : JSON.parse(text);
    } catch {
      // E.g. an HTML page of a proxy or a hotel's Wi-Fi.
      if (response.ok) throw toApiError(response.status, undefined, null);
    }
    if (!response.ok) throw toApiError(response.status, body, response.headers.get('retry-after'));
    return body;
  }

  /** Milliseconds to wait before the next try; null: do not try again. */
  function retryDelay(error: unknown, tries: number): number | null {
    if (tries >= maxAttempts) return null;
    // Up to 50 % more, so that many clients do not come back at the same moment.
    const backoff = Math.min(retryDelayMs * 2 ** (tries - 1), maxRetryDelayMs);
    const delay = backoff * (1 + Math.random() / 2);
    if (error instanceof NetworkError) return delay;
    if (!(error instanceof ApiError)) return null;
    const { status, code, retryAfterSec } = error;
    if (!RETRY_STATUSES.has(status) && status !== 429 && code !== 'IDEMPOTENCY_IN_PROGRESS') {
      return null;
    }
    // Without a time, a rate limit is not worth guessing about.
    if (retryAfterSec === undefined) return status === 429 ? null : delay;
    return retryAfterSec * 1000 > maxRetryDelayMs ? null : Math.max(retryAfterSec * 1000, delay);
  }

  async function request(operation: string, call: AnyOptions = {}): Promise<unknown> {
    const [method = '', template = ''] = operation.split(' ');
    const { signal, body } = call;
    const url = buildUrl(baseUrl, template, call.path, call.query);

    const headers: Record<string, string> = { accept: 'application/json' };
    const device = await deviceId?.();
    if (device) headers['x-device-id'] = device;
    if (options.appVersion) headers['x-app-version'] = options.appVersion;
    const isIdempotent = IDEMPOTENT_OPERATIONS.has(operation);
    if (isIdempotent) headers['idempotency-key'] = call.idempotencyKey ?? randomKey();
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let token = call.auth === false ? null : await auth?.getAccessToken();
    let hasRefreshed = false;

    for (let tries = 1; ; tries++) {
      if (token) headers.authorization = `Bearer ${token}`;
      try {
        return await attempt(url, init, signal);
      } catch (error) {
        if (
          token &&
          !hasRefreshed &&
          error instanceof ApiError &&
          error.code === 'ACCESS_TOKEN_EXPIRED'
        ) {
          // Refused before anything happened, so every request may be sent again.
          hasRefreshed = true;
          token = await newToken(token);
          if (!token) throw error;
          tries--;
          continue;
        }
        const delay = SAFE_METHODS.has(method) || isIdempotent ? retryDelay(error, tries) : null;
        if (delay === null) throw error;
        await pause(delay, signal);
      }
    }
  }

  return { request: request as CelisClient['request'] };
}
