import type { ListingStatus } from '@celis/contracts';

/** The lists of "My listings", and which status each one shows. */
export const TABS = {
  active: 'active',
  review: 'pending_review',
  refused: 'rejected',
  expired: 'expired',
  sold: 'sold',
  drafts: 'draft',
} as const satisfies Record<string, ListingStatus>;
export type Tab = keyof typeof TABS;

export const isTab = (value: unknown): value is Tab =>
  typeof value === 'string' && Object.hasOwn(TABS, value);
export const tabOf = (status: ListingStatus): Tab =>
  (Object.keys(TABS) as Tab[]).find((tab) => TABS[tab] === status) ?? 'active';

const DAY_MS = 86_400_000;

export interface Allowed {
  edit: 'edit' | 'continue' | 'copy' | null;
  markSold: boolean;
  /** null: not in this status. `from`: possible later. */
  renew: { left: number; from: Date | null } | null;
  bump: { from: Date | null } | null;
}

/** What the seller can do now (blueprint §4.2). The API decides; this says it beforehand. */
export function allowedActions(
  listing: {
    status: ListingStatus;
    owner: { expiresAt: string | null; renewalsLeft: number; nextBumpAt: string | null } | null;
  },
  remindDaysBefore: number,
  now = Date.now(),
): Allowed {
  const { status, owner } = listing;
  const isActive = status === 'active';
  const isExpired = status === 'expired';
  const left = owner?.renewalsLeft ?? 0;
  const renewable = owner?.expiresAt
    ? Date.parse(owner.expiresAt) - remindDaysBefore * DAY_MS
    : null;
  return {
    edit: isActive
      ? 'edit'
      : status === 'draft'
        ? 'continue'
        : status === 'rejected' || (isExpired && left === 0)
          ? 'copy'
          : null,
    markSold: isActive || isExpired,
    renew:
      (isActive || isExpired) && renewable !== null
        ? { left, from: isActive && renewable > now ? new Date(renewable) : null }
        : null,
    bump: isActive ? { from: owner?.nextBumpAt ? new Date(owner.nextBumpAt) : null } : null,
  };
}
