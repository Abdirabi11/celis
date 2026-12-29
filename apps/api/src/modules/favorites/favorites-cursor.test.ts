import { describe, expect, it } from 'vitest';

import { decodeFavoritesCursor, encodeFavoritesCursor } from './favorites-cursor.js';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('favorites cursor', () => {
  it('survives a round trip', () => {
    const position = { createdAt: new Date(1_800_000_000_123), listingId: crypto.randomUUID() };
    expect(decodeFavoritesCursor(encodeFavoritesCursor(position))).toEqual(position);
  });

  it.each(['', 'nonsense', encode([1, 'x']), encode([1e300, crypto.randomUUID()]), encode({})])(
    'rejects %j',
    (cursor) => {
      expect(decodeFavoritesCursor(cursor)).toBeUndefined();
    },
  );
});
