import { randomUUID } from 'node:crypto';

/** Accepted incoming request IDs: 8–128 safe characters (UUIDs, Cloudflare ray IDs, ULIDs…). */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * Reuses the caller's X-Request-Id when it is safe to log and echo back,
 * otherwise generates a new UUID. Never trusts arbitrary header content.
 */
export function resolveRequestId(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  return value !== undefined && SAFE_REQUEST_ID.test(value) ? value : randomUUID();
}
