import type { TrustTier } from '@celis/contracts';

import type { TierLimits } from './rate-limit.types.js';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Blueprint §4.4: an account is "new" for its first 7 days or while trust < 40. */
export const NEW_ACCOUNT_DAYS = 7;
export const NEW_ACCOUNT_TRUST_THRESHOLD = 40;

export interface TrustTierInput {
  createdAt: Date;
  /** Internal trust score, 0–100, starts at 50 (§4.5). */
  trustScore: number;
  /** Verified business seller (shop). */
  isProSeller: boolean;
}

/** Derives the rate-limit tier of a user (blueprint §4.4). Pro seller wins over account age. */
export function resolveTrustTier(user: TrustTierInput, now: Date = new Date()): TrustTier {
  if (user.isProSeller) return 'pro';
  const ageMs = now.getTime() - user.createdAt.getTime();
  if (ageMs < NEW_ACCOUNT_DAYS * DAY * 1000 || user.trustScore < NEW_ACCOUNT_TRUST_THRESHOLD) {
    return 'new';
  }
  return 'established';
}

interface Policy {
  bucket: string;
  windowSec: number;
  limit: TierLimits;
}

/**
 * §4.4 rate limits by trust tier. Use with a key:
 * `@RateLimit({ ...RATE_LIMIT_POLICIES.contactReveal, key: 'user' })`.
 */
export const RATE_LIMIT_POLICIES = {
  publishListing: {
    bucket: 'listing-publish',
    windowSec: DAY,
    limit: { new: 3, established: 10, pro: 50 },
  },
  /** Not in §4.4: a ceiling for scripts, far above what a person needs. */
  createListing: {
    bucket: 'listing-create',
    windowSec: HOUR,
    limit: { new: 30, established: 60, pro: 200 },
  },
  photoUpload: {
    bucket: 'photo-upload',
    windowSec: DAY,
    limit: { new: 40, established: 150, pro: 1_000 },
  },
  /** Phase 2 (chat). */
  startConversation: {
    bucket: 'conversation-start',
    windowSec: DAY,
    limit: { new: 10, established: 50, pro: 200 },
  },
  /** Phase 2 (chat). */
  sendMessage: {
    bucket: 'message-send',
    windowSec: HOUR,
    limit: { new: 60, established: 300, pro: 1_000 },
  },
  contactReveal: {
    bucket: 'contact-reveal',
    windowSec: DAY,
    limit: { new: 15, established: 60, pro: 200 },
  },
  report: {
    bucket: 'report',
    windowSec: DAY,
    limit: { new: 10, established: 20, pro: 20 },
  },
} as const satisfies Record<string, Policy>;

/**
 * OTP requests: 1 / 60 s, 5 / hour, 10 / day, the same for every tier, applied
 * per device (and per IP) by the guard and per phone number by the auth service.
 */
export const OTP_REQUEST_WINDOWS = [
  { windowSec: MINUTE, limit: 1 },
  { windowSec: HOUR, limit: 5 },
  { windowSec: DAY, limit: 10 },
] as const;

/**
 * Per-IP ceilings for auth endpoints (§2.5 "per-IP and per-device limits").
 * Generous on purpose: Somali mobile carriers put many subscribers behind one
 * carrier-grade NAT address, so a tight per-IP limit would lock out whole
 * neighbourhoods. They stop scripted SMS pumping from one host; the per-number
 * and per-device limits do the fine-grained work.
 */
export const OTP_REQUEST_IP_WINDOWS = [
  { windowSec: HOUR, limit: 30 },
  { windowSec: DAY, limit: 100 },
] as const;

/** OTP verification: each code allows 5 tries; these cap guessing across codes. */
export const OTP_VERIFY_LIMITS = {
  device: { windowSec: HOUR, limit: 30 },
  ip: { windowSec: HOUR, limit: 120 },
} as const;

/** Token refresh: a healthy client refreshes about 4 times an hour. */
export const REFRESH_LIMITS = {
  device: { windowSec: HOUR, limit: 60 },
  ip: { windowSec: HOUR, limit: 600 },
} as const;

/**
 * Maximum active listings per seller (§4.4). A cap, not a rate: enforced by the
 * listings module, kept here next to the rest of the table.
 */
export const ACTIVE_LISTING_CAPS: TierLimits = { new: 10, established: 50, pro: 500 };
