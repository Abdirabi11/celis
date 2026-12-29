import type { Prisma } from '../../../generated/prisma/client.js';

/** Any fixed number; no other code uses it. */
const LOCK = 7_301_009;

/**
 * Only the holder may write to the live index, until its transaction ends. Two
 * writers could read a listing at different moments and write in the wrong order.
 */
export async function lockIndexWrites(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::bigint)`;
}

export async function tryLockIndexWrites(tx: Prisma.TransactionClient): Promise<boolean> {
  const [row] = await tx.$queryRaw<{ locked: boolean }[]>`
    SELECT pg_try_advisory_xact_lock(${LOCK}::bigint) AS locked`;
  return row?.locked === true;
}
