import type { TrustTier, UserRole } from '@celis/contracts';

const DAY_MS = 86_400_000;

/** Blueprint §4.4: an account is "new" for its first 7 days or while trust < 40. */
export const NEW_ACCOUNT_DAYS = 7;
export const NEW_ACCOUNT_TRUST_THRESHOLD = 40;

/** §4.5. */
export const TRUST_START = 50;

/**
 * Points per event, and the most that one kind of event can change the score.
 *
 * Blocks alone cannot make an account "new" again (50 − 9 > 40), so a group
 * cannot push a seller down by blocking them. That takes a moderator's decision:
 * a rejected listing or an upheld report.
 */
export const TRUST_RULES = {
  phoneVerified: { points: 5, max: 5 },
  /** One step for each of ACCOUNT_AGE_MILESTONES. */
  accountAge: { points: 5, max: 15 },
  /** Only sales where a buyer asked for the number, so nobody earns points alone. */
  listingSold: { points: 2, max: 20 },
  /** Also listings that a moderator removed. */
  listingRejected: { points: -5, max: -30 },
  reportUpheld: { points: -15, max: -60 },
  blockReceived: { points: -3, max: -9 },
} as const;

export type TrustFactor = keyof typeof TRUST_RULES;

/** Days since sign-up. */
export const ACCOUNT_AGE_MILESTONES = [30, 90, 365] as const;

/** How often each thing happened. */
export type TrustFacts = Record<Exclude<TrustFactor, 'accountAge'>, number>;

export interface TrustResult {
  /** 0–100. */
  score: number;
  /** Points per factor, for the audit log. Factors without points are left out. */
  factors: Partial<Record<TrustFactor, number>>;
}

export function calculateTrust(facts: TrustFacts, createdAt: Date, now: Date): TrustResult {
  const age = (now.getTime() - createdAt.getTime()) / DAY_MS;
  const counts: Record<TrustFactor, number> = {
    ...facts,
    accountAge: ACCOUNT_AGE_MILESTONES.filter((days) => age >= days).length,
  };
  const factors: TrustResult['factors'] = {};
  let score = TRUST_START;
  for (const factor of Object.keys(TRUST_RULES) as TrustFactor[]) {
    const { points, max } = TRUST_RULES[factor];
    const total = points * counts[factor];
    const capped = max > 0 ? Math.min(total, max) : Math.max(total, max);
    if (capped === 0) continue;
    factors[factor] = capped;
    score += capped;
  }
  return { score: Math.min(Math.max(score, 0), 100), factors };
}

export interface TierInput {
  role: UserRole;
  createdAt: Date;
  trustScore: number;
}

/**
 * The tier behind rate limits (§4.4) and listing review (§4.6). JwtAuthGuard puts
 * it on every request as `user.trustTier`. Pro sellers keep theirs whatever the score.
 */
export function getTier(user: TierInput, now: Date = new Date()): TrustTier {
  if (user.role === 'pro') return 'pro';
  const isNew = now.getTime() - user.createdAt.getTime() < NEW_ACCOUNT_DAYS * DAY_MS;
  return isNew || user.trustScore < NEW_ACCOUNT_TRUST_THRESHOLD ? 'new' : 'established';
}
