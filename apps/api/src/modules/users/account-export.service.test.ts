import { describe, expect, it } from 'vitest';

import { toJson } from './account-export.service.js';

describe('toJson', () => {
  it('turns money into strings and dates into ISO strings, at any depth', () => {
    expect(
      toJson([{ priceMinor: 12_345n, nested: { at: new Date('2026-01-02T03:04:05Z'), n: null } }]),
    ).toEqual([{ priceMinor: '12345', nested: { at: '2026-01-02T03:04:05.000Z', n: null } }]);
  });
});
