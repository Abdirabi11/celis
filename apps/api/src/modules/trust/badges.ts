import type { Badge } from '@celis/contracts';

import type { UserRole, VerificationType } from '../../generated/prisma/client.js';

/** Public badges (blueprint §4.5). */
export function badgesFor(input: {
  role: UserRole;
  hasVerifiedPhone: boolean;
  approved: readonly VerificationType[];
}): Badge[] {
  const badges: Badge[] = [];
  if (input.hasVerifiedPhone) badges.push('phone_verified');
  if (input.approved.includes('id_document')) badges.push('id_verified');
  if (input.role === 'pro' || input.approved.includes('pro_business')) badges.push('pro_seller');
  return badges;
}
