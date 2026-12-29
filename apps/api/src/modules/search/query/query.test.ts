import { describe, expect, it } from 'vitest';

import { SearchListingsQuerySchema } from '@celis/contracts';

import { catalog, NOW } from '../testing/fixtures.js';

import { CircuitBreaker } from './circuit-breaker.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { filterGroups, pageParameters, readFacets } from './meili-search.js';
import { resolveSearch } from './resolve-search.js';
import { cutPage } from './search-page.js';

import type { SearchHit } from './search-page.js';

const resolve = (query: object) => resolveSearch(SearchListingsQuerySchema.parse(query), catalog);
const search = (query: object) => {
  const result = resolve(query);
  if ('issues' in result) throw new Error(JSON.stringify(result.issues));
  return result.search;
};
const badPaths = (query: object) => {
  const result = resolve(query);
  return 'issues' in result ? result.issues.map((issue) => issue.path) : [];
};
const filters = (query: object) => Object.fromEntries(filterGroups(search(query)));

const ID = '019b0000-0000-7000-8000-000000000001';
const hit = (over: Partial<SearchHit> = {}): SearchHit => ({
  id: ID,
  title: 't',
  priceMinor: 500,
  currency: 'USD',
  cityId: 'mog',
  districtId: null,
  image: null,
  blurhash: null,
  publishedAt: 1,
  rankAt: 1000,
  ...over,
});

describe('resolveSearch', () => {
  it('takes IDs and slugs', () => {
    expect(search({ category: 'phones', city: 'mogadishu', district: 'central' })).toMatchObject({
      category: { id: 'c-ph' },
      cityId: 'mog',
      districtId: 'mog-c',
    });
    expect(search({ category: 'c-ph', city: 'mog', district: 'mog-c' })).toMatchObject({
      category: { id: 'c-ph' },
      districtId: 'mog-c',
    });
  });

  it('includes everything below a category', () => {
    expect(search({ category: 'electronics' }).category?.subtree).toEqual(['c-el', 'c-ph']);
  });

  it('gives attribute values their type', () => {
    expect(
      search({
        category: 'electronics',
        'attrs[brand]': 'samsung,tecno',
        'attrs[dual_sim]': 'false',
        'attrs[ram]': '8',
        'attrs[colour]': 'dark "blue"',
        'attrs[extras]': 'box',
      }).attributes,
    ).toEqual([
      { key: 'brand', values: ['samsung', 'tecno'], isList: false },
      { key: 'colour', values: ['dark "blue"'], isList: false },
      { key: 'dual_sim', values: [false], isList: false },
      { key: 'extras', values: ['box'], isList: true },
      { key: 'ram', values: [8], isList: false },
    ]);
  });

  it('names what it does not know', () => {
    expect(badPaths({ category: 'x', city: 'y' })).toEqual(['category', 'city']);
    expect(badPaths({ district: 'central' })).toEqual(['district']);
    expect(badPaths({ city: 'mogadishu', district: 'har-c' })).toEqual(['district']);
    expect(badPaths({ category: 'books', 'attrs[brand]': 'samsung' })).toEqual(['attrs.brand']);
    expect(badPaths({ 'attrs[brand]': 'nokia' })).toEqual(['attrs.brand']);
    expect(badPaths({ 'attrs[ram]': 'lots' })).toEqual(['attrs.ram']);
    expect(badPaths({ 'attrs[__proto__]': 'x' })).toEqual([]);
  });

  it('sorts by relevance only when there are words', () => {
    expect(search({}).sort).toBe('newest');
    expect(search({ sort: 'relevance' }).sort).toBe('newest');
    expect(search({ q: 'tv' }).sort).toBe('relevance');
    expect(search({ q: 'tv', sort: 'price_asc' }).sort).toBe('price_asc');
  });
});

describe('cursor', () => {
  it('survives a round trip and rejects damage', () => {
    const cursor = encodeCursor('abc', { k: 5, id: ID });
    expect(decodeCursor('abc', cursor)).toEqual({ k: 5, id: ID });
    expect(decodeCursor('other', cursor)).toBeUndefined();
    expect(decodeCursor('abc', 'garbage')).toBeUndefined();
    expect(
      decodeCursor('abc', Buffer.from('{"f":"abc","p":{"k":"1; DROP"}}').toString('base64url')),
    ).toBeUndefined();
  });

  it('belongs to one search, but not to one page size or language', () => {
    const cursor =
      cutPage(search({ q: 'tv', sort: 'newest', limit: 1 }), [hit(), hit()], 0).nextCursor ?? '';
    expect(badPaths({ q: 'tv', sort: 'newest', limit: 5, locale: 'ar', cursor })).toEqual([]);
    expect(badPaths({ q: 'tv', sort: 'price_asc', cursor })).toEqual(['cursor']);
    expect(badPaths({ q: 'radio', sort: 'newest', cursor })).toEqual(['cursor']);
    expect(badPaths({ cursor: 'nonsense' })).toEqual(['cursor']);
  });
});

describe('cutPage', () => {
  it('has a next page only when there was one hit more', () => {
    const query = { limit: 1, sort: 'price_asc' };
    expect(cutPage(search(query), [hit()], 0)).toEqual({ hits: [hit()], nextCursor: null });
    const { hits, nextCursor } = cutPage(search(query), [hit(), hit({ id: 'x' })], 0);
    expect(hits).toHaveLength(1);
    expect(search({ ...query, cursor: nextCursor }).after).toEqual({ k: 500, id: ID });
  });

  it('keeps counting and the start time for relevance', () => {
    const first = cutPage(search({ q: 'tv', limit: 1 }), [hit(), hit()], 77);
    const second = search({ q: 'tv', limit: 1, cursor: first.nextCursor });
    expect(second.after).toEqual({ o: 1, t: 77 });
    const third = cutPage(second, [hit(), hit()], 99);
    expect(search({ q: 'tv', cursor: third.nextCursor }).after).toEqual({ o: 2, t: 77 });
  });
});

describe('Meilisearch parameters', () => {
  it('writes one filter per facet', () => {
    expect(filters({})).toEqual({});
    expect(
      filters({
        category: 'phones',
        city: 'mogadishu',
        district: 'central',
        price_min: '100',
        price_max: '900',
        condition: 'good,new',
        'attrs[brand]': 'samsung',
        'attrs[dual_sim]': 'true',
      }),
    ).toEqual({
      category: 'category_ids = "c-ph"',
      city: 'city_id = "mog"',
      district: 'district_id = "mog-c"',
      price: 'price_minor >= 100 AND price_minor <= 900',
      condition: 'condition IN ["good", "new"]',
      attr_brand: 'attr_brand IN ["samsung"]',
      attr_dual_sim: 'attr_dual_sim IN [true]',
    });
  });

  it('cannot be broken out of with quotes', () => {
    expect(filters({ 'attrs[colour]': 'a" OR id != "\\' })).toEqual({
      attr_colour: String.raw`attr_colour IN ["a\" OR id != \"\\"]`,
    });
  });

  it('continues after the last listing, with the ID for equal values', () => {
    const at = (sort: string) => {
      const cursor = cutPage(search({ sort, limit: 1 }), [hit(), hit()], 0).nextCursor;
      return pageParameters(search({ sort, cursor }), NOW.getTime());
    };
    expect(at('newest')).toEqual({
      sort: ['rank_at:desc', 'id:desc'],
      offset: 0,
      filter: [`(rank_at < 1000 OR (rank_at = 1000 AND id < "${ID}"))`],
    });
    expect(at('price_asc')).toMatchObject({
      sort: ['price_minor:asc', 'id:asc'],
      filter: [`(price_minor > 500 OR (price_minor = 500 AND id > "${ID}"))`],
    });
  });
});

describe('readFacets', () => {
  it('lists the next category level and the counts of each query', () => {
    const facets = readFacets(
      [
        {
          facetDistribution: {
            category_ids: { 'c-el': 3, 'c-ph': 3, 'c-bo': 5 },
            city_id: { mog: 2, har: 6 },
            attr_ram: {},
          },
          facetStats: {},
        },
        { facetDistribution: { attr_brand: { samsung: 1 } } },
      ],
      [{ fields: ['category_ids', 'city_id', 'attr_ram'] }, { fields: ['attr_brand'] }],
      { category: null },
      catalog,
    );
    expect(facets).toEqual({
      categories: [
        { value: 'c-bo', count: 5 },
        { value: 'c-el', count: 3 },
      ],
      cities: [
        { value: 'har', count: 6 },
        { value: 'mog', count: 2 },
      ],
      districts: [],
      conditions: [],
      price: null,
      attributes: { brand: [{ value: 'samsung', count: 1 }] },
    });
  });
});

describe('CircuitBreaker', () => {
  it('pauses after a failure', () => {
    const breaker = new CircuitBreaker(1000);
    expect(breaker.isOpen(0)).toBe(false);
    breaker.failed(0);
    expect([breaker.isOpen(999), breaker.isOpen(1000)]).toEqual([true, false]);
    breaker.failed(0);
    breaker.worked();
    expect(breaker.isOpen(1)).toBe(false);
  });
});
