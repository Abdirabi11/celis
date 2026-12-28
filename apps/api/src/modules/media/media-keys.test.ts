import { describe, expect, it } from 'vitest';

import { publicVariants, variantKey, variantPrefix } from './media-keys.js';

describe('variant keys', () => {
  it('depend on the content, so a URL can be cached forever', () => {
    const key = variantKey('id', 'card', Buffer.from('a'));
    expect(key).toMatch(/^media\/id\/card-[0-9a-f]{12}\.webp$/);
    expect(key.startsWith(variantPrefix('id'))).toBe(true);
    expect(variantKey('id', 'card', Buffer.from('a'))).toBe(key);
    expect(variantKey('id', 'card', Buffer.from('b'))).not.toBe(key);
    expect(variantKey('id', 'fullAvif', Buffer.from('a'))).toMatch(/\/full-[0-9a-f]{12}\.avif$/);
  });
});

describe('publicVariants', () => {
  const variant = { key: 'media/id/x.webp', w: 1, h: 2, bytes: 3 };

  it('replaces keys with CDN URLs', () => {
    const all = { thumb: variant, card: variant, full: variant, fullAvif: variant };
    expect(publicVariants('https://cdn.celis.so', all)?.card).toEqual({
      url: 'https://cdn.celis.so/media/id/x.webp',
      w: 1,
      h: 2,
      bytes: 3,
    });
  });

  it('is null when there are no variants', () => {
    expect(publicVariants('https://cdn.celis.so', null)).toBeNull();
    expect(publicVariants('https://cdn.celis.so', { thumb: variant })).toBeNull();
  });
});
