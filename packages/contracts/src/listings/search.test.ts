import { describe, expect, it } from 'vitest';

import { SearchListingsQuerySchema } from './search.js';

const parse = (query: object) => SearchListingsQuerySchema.parse(query);
const badPaths = (query: object) =>
  SearchListingsQuerySchema.safeParse(query).error?.issues.map((issue) => issue.path.join('.'));

describe('SearchListingsQuerySchema', () => {
  it('has defaults, and treats empty parameters as missing', () => {
    const defaults = { attrs: {}, limit: 20, fields: 'card', facets: false, locale: 'so' };
    expect(parse({})).toEqual(defaults);
    expect(parse({ q: '', category: '', price_min: '', condition: '' })).toEqual(defaults);
  });

  it('reads attribute filters, lists and numbers', () => {
    expect(
      parse({
        q: '  samsung \n a15 ',
        'attrs[brand]': 'samsung, tecno,samsung',
        'attrs[ram_gb]': ['4', '8'],
        condition: 'new,good',
        price_min: '100',
        price_max: '5000',
        facets: '1',
        locale: 'ar',
      }),
    ).toMatchObject({
      q: 'samsung a15',
      attrs: { brand: ['samsung', 'tecno'], ram_gb: ['4', '8'] },
      condition: ['new', 'good'],
      price_min: 100,
      price_max: 5000,
      facets: true,
      locale: 'ar',
    });
  });

  it('refuses nonsense', () => {
    expect(badPaths({ category: 'a"b' })).toEqual(['category']);
    expect(badPaths({ condition: 'new,broken' })).toEqual(['condition.1']);
    expect(badPaths({ price_min: '10', price_max: '5' })).toEqual(['price_max']);
    expect(badPaths({ price_min: '-1' })).toEqual(['price_min']);
    expect(badPaths({ limit: '51' })).toEqual(['limit']);
    expect(badPaths({ sort: 'random' })).toEqual(['sort']);
    expect(badPaths({ fields: 'everything' })).toEqual(['fields']);
    expect(badPaths({ q: 'x'.repeat(101) })).toEqual(['q']);
  });

  it('ignores a plain attrs parameter and falls back to Somali', () => {
    expect(parse({ attrs: 'x', locale: 'fr' })).toMatchObject({ attrs: {}, locale: 'so' });
  });
});
