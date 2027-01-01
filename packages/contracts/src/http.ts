import { z } from 'zod';

/** Request/response header carrying the request ID (echoed back on every response). */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Header carrying the client's device ID: a UUID generated once per install
 * (mobile) or per browser profile (web) and kept in local storage. Used for
 * rate limiting, refresh-token families and abuse signals. Not a secret.
 */
export const DEVICE_ID_HEADER = 'x-device-id';

export const DeviceIdSchema = z.uuid();

/**
 * Header naming the app and its version, e.g. `android/1.4.0`. Only the mobile app sends it:
 * people update apps rarely, so problems have to be traced to a version. Not trusted.
 */
export const APP_VERSION_HEADER = 'x-app-version';

/** Rate-limit response headers (IETF draft "RateLimit header fields"). */
export const RATE_LIMIT_HEADERS = {
  limit: 'RateLimit-Limit',
  remaining: 'RateLimit-Remaining',
  retryAfter: 'Retry-After',
} as const;

/**
 * Request header of POST routes that create something: a retry with the same key
 * and body returns the first response instead of creating a second thing.
 */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const IdempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
export const IDEMPOTENCY_TTL_SEC = 24 * 60 * 60;
/** Response header, `true` when the response is a repeated one. */
export const IDEMPOTENCY_REPLAYED_HEADER = 'idempotency-replayed';

/** Trust tiers that scale per-user limits (blueprint §4.4). */
export const TRUST_TIERS = ['new', 'established', 'pro'] as const;
export type TrustTier = (typeof TRUST_TIERS)[number];
