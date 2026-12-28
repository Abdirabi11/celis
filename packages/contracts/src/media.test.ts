import { describe, expect, it } from 'vitest';

import { MAX_UPLOAD_BYTES, UploadUrlBodySchema } from './media.js';

const body = { kind: 'listing', contentType: 'image/jpeg', bytes: 1, sha256: 'a'.repeat(64) };

describe('UploadUrlBodySchema', () => {
  it('accepts the documented types up to 5 MB', () => {
    for (const contentType of ['image/jpeg', 'image/webp', 'image/png', 'image/heic']) {
      expect(
        UploadUrlBodySchema.safeParse({ ...body, contentType, bytes: MAX_UPLOAD_BYTES }).success,
      ).toBe(true);
    }
  });

  it.each([
    { contentType: 'image/svg+xml' },
    { contentType: 'image/gif' },
    { bytes: MAX_UPLOAD_BYTES + 1 },
    { bytes: 0 },
    { bytes: 1.5 },
    { sha256: 'A'.repeat(64) },
    { sha256: 'a'.repeat(63) },
    { kind: 'id_doc' },
  ])('rejects %j', (over) => {
    expect(UploadUrlBodySchema.safeParse({ ...body, ...over }).success).toBe(false);
  });
});
