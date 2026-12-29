import { describe, expect, it } from 'vitest';

import { ListingDecisionBodySchema, SuspendUserBodySchema, UserBadgeBodySchema } from './admin.js';
import { CreateAppealBodySchema } from './moderation.js';

describe('ListingDecisionBodySchema', () => {
  const ok = (body: object) => ListingDecisionBodySchema.safeParse(body).success;

  it('needs a reason exactly when the listing goes offline', () => {
    expect(ok({ decision: 'approve' })).toBe(true);
    expect(ok({ decision: 'approve', reasonCode: 'duplicate' })).toBe(false);
    expect(ok({ decision: 'reject' })).toBe(false);
    expect(ok({ decision: 'remove', reasonCode: 'counterfeit' })).toBe(true);
    expect(ok({ decision: 'remove', reasonCode: 'because' })).toBe(false);
  });

  it('needs an explanation for "other"', () => {
    expect(ok({ decision: 'reject', reasonCode: 'other' })).toBe(false);
    expect(ok({ decision: 'reject', reasonCode: 'other', note: '  ' })).toBe(false);
    expect(ok({ decision: 'reject', reasonCode: 'other', note: 'Blank page' })).toBe(true);
  });
});

it('suspends for a limited time only', () => {
  const ok = (body: object) => SuspendUserBodySchema.safeParse(body).success;
  expect(ok({ reasonCode: 'offensive', days: 3 })).toBe(true);
  expect(ok({ reasonCode: 'offensive' })).toBe(false);
  expect(ok({ reasonCode: 'offensive', days: 0 })).toBe(false);
});

it('does not grant the ID badge before Phase 2', () => {
  expect(UserBadgeBodySchema.safeParse({ badge: 'id_document', granted: true }).success).toBe(
    false,
  );
});

it('appeals name a listing, or the own account', () => {
  const ok = (body: object) => CreateAppealBodySchema.safeParse(body).success;
  const message = 'This was a mistake.';
  expect(ok({ targetType: 'user', message })).toBe(true);
  expect(ok({ targetType: 'listing', message })).toBe(false);
  expect(ok({ targetType: 'user', message: 'no' })).toBe(false);
});
