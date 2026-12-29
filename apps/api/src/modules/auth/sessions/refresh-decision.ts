/** Why a session row was revoked. Stored in sessions.revoked_reason. */
export const REVOKE_REASONS = [
  'rotated',
  'logout',
  'logout_all',
  'new_login',
  'reuse_detected',
  'device_mismatch',
  'account_blocked',
  'user_revoked',
  'account_deleted',
  'two_factor_disabled',
] as const;
export type RevokeReason = (typeof REVOKE_REASONS)[number];

export interface RefreshCandidate {
  deviceId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
}

/**
 * What to do with a presented refresh token (blueprint §3.2):
 * - rotate: valid → revoke it and issue its successor in the same family.
 * - reuse: it was already rotated → someone holds a stolen copy (or the real
 *   client replayed it): revoke the whole family and audit it.
 * - device_mismatch: valid token from another device → treated as theft too.
 * - reject: unknown, expired or revoked for another reason → 401, nothing else.
 */
export type RefreshDecision = 'rotate' | 'reuse' | 'device_mismatch' | 'reject';

export function decideRefresh(
  session: RefreshCandidate | null,
  deviceId: string,
  now: Date,
): RefreshDecision {
  if (!session) return 'reject';
  if (session.revokedAt) return session.revokedReason === 'rotated' ? 'reuse' : 'reject';
  if (session.deviceId !== deviceId) return 'device_mismatch';
  if (session.expiresAt.getTime() <= now.getTime()) return 'reject';
  return 'rotate';
}
