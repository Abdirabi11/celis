import { SmsSendError } from '../sms-provider.js';

import type { SmsProviderName } from '../sms-provider.js';

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface PostOptions {
  provider: SmsProviderName;
  url: string;
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal | undefined;
  fetch: FetchLike;
}

/**
 * POSTs and returns the parsed JSON body. Errors carry only the HTTP status:
 * provider error bodies often echo the request (number and text), so they are
 * never included in messages or logs.
 */
export async function postForJson(options: PostOptions): Promise<unknown> {
  let response: Response;
  try {
    response = await options.fetch(options.url, {
      method: 'POST',
      headers: { accept: 'application/json', ...options.headers },
      body: options.body,
      signal: options.signal ?? null,
    });
  } catch (error) {
    throw new SmsSendError(options.provider, 'request failed', { cause: errorName(error) });
  }
  if (!response.ok) {
    // Drain the body so the connection can be reused, but do not keep it.
    await response.arrayBuffer().catch(() => undefined);
    throw new SmsSendError(options.provider, `HTTP ${String(response.status)}`, {
      httpStatus: response.status,
    });
  }
  try {
    const json: unknown = await response.json();
    return json;
  } catch {
    throw new SmsSendError(options.provider, 'response was not JSON');
  }
}

export function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

/** E.164 without the leading "+", as most SMS APIs want it. */
export function msisdn(e164: string): string {
  return e164.replace(/^\+/, '');
}

/** Reads a nested property without trusting the payload's shape. */
export function pick(value: unknown, ...path: string[]): unknown {
  let current: unknown = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function pickString(value: unknown, ...path: string[]): string | undefined {
  const found = pick(value, ...path);
  if (typeof found === 'string' && found !== '') return found;
  if (typeof found === 'number') return String(found);
  return undefined;
}

function errorName(error: unknown): string {
  if (error instanceof Error) return error.name === 'AbortError' ? 'aborted' : error.name;
  return 'unknown';
}
