import { createHmac } from 'node:crypto';

import type { ApiLocale } from '@celis/contracts';

import type { Prisma } from '../../../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;

export interface RequestContext {
  deviceId?: string | undefined;
  ip?: string | undefined;
}

/**
 * What a code or link is for. A `link` request only works for the signed-in
 * user who made it: otherwise someone could mail their own link request to a
 * victim and have the victim's click attach the address to the wrong account.
 */
export type VerificationTarget = { purpose: 'login' } | { purpose: 'link'; userId: string };

/** A phone or email whose ownership was just proven. */
export interface VerifiedValue {
  type: 'phone' | 'email';
  value: string;
  /** Language the code or link was requested in. */
  locale: ApiLocale;
}

/**
 * Runs in the transaction that consumes the code or link. If it throws, the
 * code or link is not used up.
 */
export type OnVerified<T> = (tx: Tx, verified: VerifiedValue) => Promise<T>;

export function targetColumns(target: VerificationTarget): {
  purpose: string;
  userId: string | null;
} {
  return { purpose: target.purpose, userId: target.purpose === 'link' ? target.userId : null };
}

/** Rate-limit identity for a phone or email: keyed HMAC, so Redis keys hold no personal data. */
export function identityRateKey(secret: string, value: string): string {
  return createHmac('sha256', secret).update(`rl:${value}`).digest('base64url').slice(0, 22);
}
