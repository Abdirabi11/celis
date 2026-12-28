import { describe, expect, it } from 'vitest';

import { parseIdempotencyKey } from './idempotency.js';

describe('parseIdempotencyKey', () => {
  it('accepts UUIDs and similar', () => {
    const key = '019b0000-0000-7000-8000-000000000001';
    expect(parseIdempotencyKey(key)).toBe(key);
  });

  it.each([undefined, '', 'short', 'with space 123', 'x'.repeat(129), ['aaaaaaaa', 'bbbbbbbb']])(
    'refuses %j',
    (header) => {
      expect(() => parseIdempotencyKey(header)).toThrow('Idempotency-Key');
    },
  );
});
