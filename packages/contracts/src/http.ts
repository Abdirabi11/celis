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

/** Rate-limit response headers (IETF draft "RateLimit header fields"). */
export const RATE_LIMIT_HEADERS = {
  limit: 'RateLimit-Limit',
  remaining: 'RateLimit-Remaining',
  retryAfter: 'Retry-After',
} as const;

/** Trust tiers that scale per-user limits (blueprint §4.4). */
export const TRUST_TIERS = ['new', 'established', 'pro'] as const;
export type TrustTier = (typeof TRUST_TIERS)[number];
