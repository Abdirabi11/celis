import { SavedSearchQuerySchema } from '@celis/contracts';
import { NO_FILTERS, toApiQuery } from '@celis/contracts/search-filters';
import type { SearchFilters } from '@celis/contracts/search-filters';

import { ageOf } from '../lib/age';

import {
  fromSavedQuery,
  inOrder,
  toCents,
  toDollars,
  toggleAttribute,
  toggleCondition,
  toSavedQuery,
  withCategory,
  withCity,
} from './filters';

const EVERYTHING: SearchFilters = {
  q: 'galaxy',
  category: 'smartphones',
  city: 'mogadishu',
  district: 'hodan',
  priceMin: 1250,
  priceMax: 30_000,
  conditions: ['new', 'good'],
  attrs: { brand: ['samsung', 'tecno'], dual_sim: ['true'] },
  sort: 'price_asc',
};

test('another category drops the attributes, another city the district', () => {
  expect(withCategory(EVERYTHING, 'tv')).toEqual({ ...EVERYTHING, category: 'tv', attrs: {} });
  expect(withCity(EVERYTHING, null)).toEqual({ ...EVERYTHING, city: null, district: null });
});

test('choices go on and off, and leave nothing empty behind', () => {
  expect(toggleCondition(EVERYTHING, 'new').conditions).toEqual(['good']);
  expect(toggleCondition(EVERYTHING, 'fair').conditions).toEqual(['new', 'good', 'fair']);
  const one = toggleAttribute(NO_FILTERS, 'brand', 'samsung');
  expect(one.attrs).toEqual({ brand: ['samsung'] });
  expect(toggleAttribute(one, 'brand', 'samsung').attrs).toEqual({});
});

test.each([
  ['12.5', 1250],
  ['12,5', 1250],
  [' 100 ', 10_000],
  ['0', 0],
  ['100000', 10_000_000],
  ['100001', null],
  ['', null],
  ['abc', null],
  ['-5', null],
  ['1.234', null],
])('the price %p is %p cents', (typed, cents) => {
  expect(toCents(typed)).toBe(cents);
});

test('prices are shown as typed, and turned when they are the wrong way around', () => {
  expect([toDollars(1250), toDollars(null)]).toEqual(['12.5', '']);
  const turned = inOrder({ ...NO_FILTERS, priceMin: 500, priceMax: 100 });
  expect(turned).toMatchObject({ priceMin: 100, priceMax: 500 });
});

test('a saved search comes back as it was, in the form the API accepts', () => {
  const saved = toSavedQuery(EVERYTHING);
  expect(SavedSearchQuerySchema.parse(saved)).toEqual(saved);
  expect(saved && fromSavedQuery(saved)).toEqual(EVERYTHING);
  // An order alone is no search.
  expect(toSavedQuery({ ...NO_FILTERS, sort: 'newest' })).toBeNull();
});

test('asks the API for lists as one text', () => {
  expect(toApiQuery(EVERYTHING)).toMatchObject({
    condition: 'new,good',
    price_min: 1250,
    attrs: { brand: 'samsung,tecno', dual_sim: 'true' },
  });
});

test.each([
  [30_000, { unit: 'now', count: 0 }],
  [-5000, { unit: 'now', count: 0 }],
  [5 * 60_000, { unit: 'minute', count: 5 }],
  [26 * 3_600_000, { unit: 'day', count: 1 }],
  [400 * 86_400_000, { unit: 'year', count: 1 }],
])('%d ms ago', (passed, age) => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  expect(ageOf(new Date(now - passed).toISOString(), now)).toEqual(age);
});
