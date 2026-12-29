import { ERROR_CODES } from '@celis/contracts';

import { staffRank } from '../../common/auth/staff.js';
import { AppError } from '../../common/errors/app-error.js';

import type { StaffActor } from '../../common/auth/staff.js';
import type { User } from '../../generated/prisma/client.js';

/** Nobody decides about themselves. */
export function assertNotSelf(actor: StaffActor, userId: string): void {
  if (actor.id === userId) {
    throw new AppError(ERROR_CODES.SELF_ACTION_NOT_ALLOWED, 'Another moderator has to do this');
  }
}

/** Staff can only be restricted by somebody with a higher role; admins also by other admins. */
export function assertMayRestrict(actor: StaffActor, target: Pick<User, 'id' | 'role'>): void {
  assertNotSelf(actor, target.id);
  const rank = staffRank(target.role);
  if (rank > 0 && staffRank(actor.role) <= rank && actor.role !== 'admin') {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'You cannot restrict a colleague with your role');
  }
}
