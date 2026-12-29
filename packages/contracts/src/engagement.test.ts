import { describe, expect, it } from 'vitest';

import { CreateReportBodySchema, CreateSavedSearchBodySchema } from './index.js';

const search = (query: object) => CreateSavedSearchBodySchema.safeParse({ query });

describe('CreateSavedSearchBodySchema', () => {
  it('takes the filters of the listing search', () => {
    const query = {
      q: '  samsung   a15 ',
      category: 'smartphones',
      price_max: 20_000,
      condition: ['new'],
      attrs: { brand: ['samsung', 'tecno'] },
      sort: 'newest',
    };
    expect(search(query).data).toEqual({ query: { ...query, q: 'samsung a15' }, notify: true });
  });

  it.each([
    ['nothing', {}],
    ['only a sort', { sort: 'newest' }],
    ['empty attributes', { attrs: {} }],
    ['paging', { q: 'tv', cursor: 'x' }],
    ['a price range upside down', { price_min: 5, price_max: 1 }],
    ['blank words', { q: '  ' }],
    ['strange attribute keys', { attrs: { 'a b': ['x'] } }],
  ])('refuses %s', (_name, query) => {
    expect(search(query).success).toBe(false);
  });
});

describe('CreateReportBodySchema', () => {
  const report = { targetType: 'listing', targetId: crypto.randomUUID(), reason: 'scam' };
  it('treats an empty note as no note', () => {
    expect(CreateReportBodySchema.parse({ ...report, details: '  ' }).details).toBeUndefined();
  });
  it('does not take messages yet', () => {
    expect(CreateReportBodySchema.safeParse({ ...report, targetType: 'message' }).success).toBe(
      false,
    );
  });
});
