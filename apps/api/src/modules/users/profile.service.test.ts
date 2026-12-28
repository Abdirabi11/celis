import { describe, expect, it } from 'vitest';

import { badgesFor } from './profile.service.js';

describe('badgesFor', () => {
  it('shows nothing for an email-only user', () => {
    expect(badgesFor({ role: 'user', hasVerifiedPhone: false, approved: [] })).toEqual([]);
  });

  it('derives each badge from its source', () => {
    expect(badgesFor({ role: 'user', hasVerifiedPhone: true, approved: ['id_document'] })).toEqual([
      'phone_verified',
      'id_verified',
    ]);
    expect(badgesFor({ role: 'pro', hasVerifiedPhone: false, approved: [] })).toEqual([
      'pro_seller',
    ]);
    expect(
      badgesFor({ role: 'user', hasVerifiedPhone: false, approved: ['pro_business'] }),
    ).toEqual(['pro_seller']);
  });
});
