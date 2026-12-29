import { expect, it } from 'vitest';

import type { NotificationContent } from '@celis/contracts';

import { isCurrent } from './is-current.js';

const now = new Date('2027-01-31T08:00:00Z');
const later = new Date('2027-02-02T08:00:00Z');
const listing = { listingId: '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d', title: 'TV' };
const expiring: NotificationContent = {
  type: 'listing_expiring',
  ...listing,
  expiresAt: later.toISOString(),
  canRenew: true,
};
const active = { status: 'active', statusUntil: null } as const;

it.each([
  ['still online', expiring, active, { status: 'active', expiresAt: later }, true],
  [
    'renewed meanwhile',
    expiring,
    active,
    { status: 'active', expiresAt: new Date('2027-03-02T08:00:00Z') },
    false,
  ],
  ['sold meanwhile', expiring, active, { status: 'sold', expiresAt: later }, false],
  ['listing gone', expiring, active, null, false],
  [
    'rejected, not appealed',
    { type: 'listing_rejected', ...listing, reasonCode: 'other' },
    active,
    { status: 'rejected', expiresAt: null },
    true,
  ],
  [
    'approved, then removed',
    { type: 'listing_approved', ...listing },
    active,
    { status: 'removed', expiresAt: null },
    false,
  ],
  [
    'banned, still so',
    { type: 'account_banned', reasonCode: 'other' },
    { status: 'banned', statusUntil: null },
    null,
    true,
  ],
  ['unbanned meanwhile', { type: 'account_banned', reasonCode: 'other' }, active, null, false],
  [
    'suspension over',
    { type: 'account_restricted', kind: 'suspended', reasonCode: 'other', until: null },
    { status: 'suspended', statusUntil: now },
    null,
    false,
  ],
  ['welcome', { type: 'welcome' }, active, null, true],
  ['deleted account', { type: 'welcome' }, { status: 'deleted', statusUntil: null }, null, false],
] as const)('%s', (_name, content, user, row, expected) => {
  expect(isCurrent(content, user, row, now)).toBe(expected);
});
