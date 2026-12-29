import type { UserStatus } from '@celis/contracts';

/**
 * A limit or suspension ends on time, also before the background job has set the
 * account to `active`.
 */
export function effectiveStatus(
  user: { status: UserStatus; statusUntil: Date | null },
  now: Date,
): UserStatus {
  const temporary = user.status === 'limited' || user.status === 'suspended';
  return temporary && user.statusUntil !== null && user.statusUntil <= now ? 'active' : user.status;
}
