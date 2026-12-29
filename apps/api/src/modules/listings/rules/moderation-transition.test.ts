import { describe, expect, it } from 'vitest';

import { LISTING_STATUSES } from '@celis/contracts';

import { transition } from './moderation-transition.js';

describe('transition', () => {
  const after = (decision: 'approve' | 'reject' | 'remove', hasOpenCase: boolean) =>
    Object.fromEntries(
      LISTING_STATUSES.map((status) => [
        status,
        transition(decision, { status, isDeletedBySeller: false, hasOpenCase }),
      ]),
    );

  it('approves', () => {
    const expected = {
      draft: null,
      pending_review: 'active',
      active: 'active',
      rejected: null,
      sold: 'sold',
      expired: 'expired',
      removed: null,
    };
    expect(after('approve', true)).toEqual(expected);
    expect(after('approve', false)).toEqual(expected);
  });

  it('rejects', () => {
    const expected = {
      draft: null,
      pending_review: 'rejected',
      active: 'rejected',
      rejected: 'rejected',
      sold: null,
      expired: 'rejected',
      removed: null,
    };
    expect(after('reject', true)).toEqual(expected);
    expect(after('reject', false)).toEqual({ ...expected, rejected: null });
  });

  it('removes everything but drafts and what is removed already', () => {
    expect(after('remove', false)).toEqual({
      draft: null,
      pending_review: 'removed',
      active: 'removed',
      rejected: 'removed',
      sold: 'removed',
      expired: 'removed',
      removed: null,
    });
  });

  it('still decides about a reported listing that its seller deleted', () => {
    const deleted = { status: 'removed', isDeletedBySeller: true } as const;
    const decide = (decision: 'approve' | 'reject' | 'remove', hasOpenCase: boolean) =>
      transition(decision, { ...deleted, hasOpenCase });
    expect([decide('approve', true), decide('remove', true)]).toEqual(['removed', 'removed']);
    expect(decide('reject', true)).toBeNull();
    expect(decide('remove', false)).toBeNull();
  });
});
