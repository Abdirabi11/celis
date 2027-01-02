import { describe, expect, it } from 'vitest';

import { LISTING_STATUSES } from '@celis/contracts';
import type { ListingStatus } from '@celis/contracts';

import { allowedActions, isTab, tabOf } from './mine.js';

const NOW = Date.parse('2026-12-31T12:00:00.000Z');
const inDays = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
const allowed = (
  status: ListingStatus,
  { expires = 10, left = 3, nextBump = null as number | null } = {},
) =>
  allowedActions(
    {
      status,
      owner: {
        expiresAt: inDays(expires),
        renewalsLeft: left,
        nextBumpAt: nextBump === null ? null : inDays(nextBump),
      },
    },
    3,
    NOW,
  );

describe('allowedActions', () => {
  it('an online listing: renewing starts three days before the end', () => {
    expect(allowed('active')).toEqual({
      edit: 'edit',
      markSold: true,
      renew: { left: 3, from: new Date(inDays(7)) },
      bump: { from: null },
    });
    expect(allowed('active', { expires: 2 }).renew).toEqual({ left: 3, from: null });
    expect(allowed('active', { nextBump: 4 }).bump).toEqual({ from: new Date(inDays(4)) });
  });

  it('an expired one is renewed, or posted again when nothing is left', () => {
    expect(allowed('expired', { expires: -5 })).toMatchObject({
      edit: null,
      renew: { left: 3, from: null },
      bump: null,
    });
    expect(allowed('expired', { expires: -5, left: 0 }).edit).toBe('copy');
  });

  it.each([
    ['draft', 'continue'],
    ['rejected', 'copy'],
    ['pending_review', null],
    ['sold', null],
  ] as const)('%s: %s', (status, edit) => {
    expect(allowed(status)).toEqual({ edit, markSold: false, renew: null, bump: null });
  });
});

it('every status has a tab; names from the address are checked', () => {
  for (const status of LISTING_STATUSES) expect(isTab(tabOf(status))).toBe(true);
  expect(isTab('toString')).toBe(false);
  expect(isTab(['sold'])).toBe(false);
});
