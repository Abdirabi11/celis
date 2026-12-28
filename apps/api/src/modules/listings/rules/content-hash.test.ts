import { describe, expect, it } from 'vitest';

import { contentHash, normalizeTitle, priceBucket } from './content-hash.js';

const base = { title: 'iPhone 13 128GB', categoryId: 'c1', priceMinor: 40_000n };

describe('contentHash', () => {
  it('ignores case, punctuation, word order and small price changes', () => {
    const hash = contentHash(base);
    expect(contentHash({ ...base, title: '128gb – IPHONE 13!!' })).toBe(hash);
    expect(contentHash({ ...base, priceMinor: 40_100n })).toBe(hash);
  });

  it('changes with the product, the category and a really different price', () => {
    const hash = contentHash(base);
    expect(contentHash({ ...base, title: 'iPhone 14 128GB' })).not.toBe(hash);
    expect(contentHash({ ...base, categoryId: 'c2' })).not.toBe(hash);
    expect(contentHash({ ...base, priceMinor: 80_000n })).not.toBe(hash);
  });

  it('treats giveaways as their own bucket', () => {
    expect(priceBucket(0n)).toBe(-1);
    expect(priceBucket(1n)).toBe(0);
  });

  it('keeps Arabic words and drops vowel marks', () => {
    expect(normalizeTitle('هَاتِف جديد')).toBe(normalizeTitle('جديد هاتف'));
  });
});
