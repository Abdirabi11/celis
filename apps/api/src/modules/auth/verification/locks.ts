import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../../../common/errors/app-error.js';

import type { Tx, VerificationTarget } from './verification.js';

// Lock order, everywhere, so transactions cannot deadlock:
//   identity value → user row → otp_requests row → session family.

/** Serialises everything that decides who owns a phone or email, until the transaction ends. */
export async function lockIdentityValue(tx: Tx, value: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`identity:${value}`}, 0))`;
}

/**
 * Locks the user row. NO KEY UPDATE, not UPDATE: inserts that reference the
 * user (e.g. a session during a token refresh) must not wait, or they could deadlock.
 */
export async function lockActiveUser(tx: Tx, userId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
  if (rows[0] === undefined || rows[0].status === 'deleted') {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'This account no longer exists');
  }
}

/** Everything a code or link needs locked before it is consumed. */
export async function lockForVerification(
  tx: Tx,
  value: string,
  target: VerificationTarget,
): Promise<void> {
  await lockIdentityValue(tx, value);
  if (target.purpose === 'link') await lockActiveUser(tx, target.userId);
}
