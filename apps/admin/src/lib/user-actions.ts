import { STAFF_ROLES } from '@celis/contracts';
import type { StaffRole, UserRole, UserStatus } from '@celis/contracts';

import { hasRole } from '@/lib/access';

export type UserAction = 'limit' | 'suspend' | 'ban' | 'unban';

export interface ActionOptions {
  actions: UserAction[];
  /** Why there are none, or fewer. */
  hint: 'self' | 'colleague' | 'needsSenior' | null;
}

const SEVERITY: Record<UserStatus, number> = {
  active: 0,
  limited: 1,
  suspended: 2,
  banned: 3,
  deleted: 4,
};

/** What this staff member may do to that account. The API's rules (admin/staff-rules.ts), again. */
export function userActions(
  me: { id: string; role: StaffRole },
  user: { id: string; role: UserRole; status: UserStatus },
): ActionOptions {
  if (user.status === 'deleted') return { actions: [], hint: null };
  if (user.id === me.id) return { actions: [], hint: 'self' };
  const rank = (role: UserRole) => (STAFF_ROLES as readonly UserRole[]).indexOf(role);
  if (rank(user.role) >= 0 && rank(user.role) >= rank(me.role) && me.role !== 'admin') {
    return { actions: [], hint: 'colleague' };
  }
  const isSenior = hasRole(me.role, 'senior_moderator');
  const severity = SEVERITY[user.status];
  const actions: UserAction[] = [
    ...(severity <= SEVERITY.limited ? (['limit'] as const) : []),
    ...(isSenior && severity <= SEVERITY.suspended ? (['suspend'] as const) : []),
    ...(isSenior && severity < SEVERITY.banned ? (['ban'] as const) : []),
    ...(isSenior && severity > SEVERITY.active ? (['unban'] as const) : []),
  ];
  return { actions, hint: isSenior ? null : 'needsSenior' };
}
