import { describe, expect, it } from 'vitest';

import { LISTING_CONDITIONS, SEARCH_SORTS, SearchListingsQuerySchema } from '@celis/contracts';

import {
  CONDITIONS,
  NO_FILTERS,
  paramPairs,
  parseFilters,
  searchHref,
  SORTS,
  toApiQuery,
  toSearchParams,
} from './search-url';

import type { SearchFilters } from './search-url';

const parse = (query: string) => parseFilters(new URLSearchParams(query));

const EVERYTHING: SearchFilters = {
  q: 'samsung galaxy',
  category: 'smartphones',
  city: 'mogadishu',
  district: 'hodan',
  priceMin: 1_250,
  priceMax: 30_000,
  conditions: ['new', 'good'],
  attrs: { brand: ['samsung', 'tecno'], dual_sim: ['true'] },
  sort: 'price_asc',
};

it('knows every condition and order of the API', () => {
  expect([...CONDITIONS].sort()).toEqual([...LISTING_CONDITIONS].sort());
  expect([...SORTS].sort()).toEqual([...SEARCH_SORTS].sort());
});

describe('address ↔ filters', () => {
  it.each<[string, Partial<SearchFilters>]>([
    ['nothing', {}],
    ['everything', EVERYTHING],
    ['words in Arabic', { q: 'هاتف شاومي' }],
    ['signs with a meaning in addresses', { q: 'a&b=c #1 +50%' }],
    ['a free price', { priceMin: 0, priceMax: 0 }],
    ['cents', { priceMax: 1_999 }],
  ])('%s comes back unchanged', (_name, change) => {
    const filters = { ...NO_FILTERS, ...change };
    expect(parseFilters(toSearchParams(filters))).toEqual(filters);
    const url = new URL(searchHref('ar', filters), 'https://celis.test');
    expect(url.pathname).toBe('/ar/search');
    expect(parseFilters(url.searchParams)).toEqual(filters);
  });

  it('writes dollars, and nothing that was not chosen', () => {
    expect(searchHref('so', {})).toBe('/so/search');
    expect(decodeURIComponent(searchHref('en', EVERYTHING))).toBe(
      '/en/search?q=samsung+galaxy&category=smartphones&city=mogadishu&district=hodan&price_min=12.5&price_max=300&condition=new,good&attrs[brand]=samsung,tecno&attrs[dual_sim]=true&sort=price_asc',
    );
  });

  it('one search has one address, however it was put together', () => {
    const a = parse('attrs[ram_gb]=8&attrs[brand]=tecno,samsung&condition=good&condition=new');
    const b = parse('condition=new,good&attrs[brand]=samsung&attrs[brand]=tecno&attrs[ram_gb]=8');
    expect(searchHref('so', a)).toBe(searchHref('so', b));
  });

  it('reads a form sent without scripts, with its empty fields', () => {
    const form =
      'q=&category=books&sort=&city=mogadishu&district=&price_min=&price_max=20&condition=good&condition=fair';
    expect(parse(form)).toEqual({
      ...NO_FILTERS,
      category: 'books',
      city: 'mogadishu',
      priceMax: 2_000,
      conditions: ['good', 'fair'],
    });
  });

  it('leaves out what makes no sense', () => {
    expect(
      parse(
        'category=../x&city=a%20b&price_min=-5&price_max=99999999&condition=stolen&sort=best&attrs[a-b]=1&attrs[__proto__]=&x=1',
      ),
    ).toEqual(NO_FILTERS);
    expect(parse(`q=%20 a %20 b%20&attrs[__proto__]=x`)).toMatchObject({ q: 'a b' });
    expect(parse(`q=${'x'.repeat(500)}`).q).toHaveLength(100);
    expect(parse('price_min=50&price_max=10')).toMatchObject({ priceMin: 1_000, priceMax: 5_000 });
  });

  it('takes the searchParams of a page', () => {
    const pairs = paramPairs({ q: 'tv', condition: ['new', 'good'], city: undefined });
    expect(parseFilters(pairs)).toMatchObject({ q: 'tv', conditions: ['new', 'good'], city: null });
  });
});

it('the API understands the query', () => {
  const { attrs, ...query } = toApiQuery(EVERYTHING);
  const sent = {
    ...query,
    ...Object.fromEntries(Object.entries(attrs).map(([key, value]) => [`attrs[${key}]`, value])),
  };
  expect(SearchListingsQuerySchema.parse(sent)).toMatchObject({
    q: 'samsung galaxy',
    category: 'smartphones',
    city: 'mogadishu',
    district: 'hodan',
    price_min: 1_250,
    price_max: 30_000,
    condition: ['new', 'good'],
    attrs: { brand: ['samsung', 'tecno'], dual_sim: ['true'] },
    sort: 'price_asc',
  });
  expect(SearchListingsQuerySchema.parse(toApiQuery(NO_FILTERS))).toMatchObject({ limit: 20 });
});
