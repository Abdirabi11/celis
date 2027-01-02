import { describe, expect, it } from 'vitest';

import { LOCALES } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import {
  changesOf,
  checkForm,
  parsePrice,
  priceText,
  problemsOfApi,
  withCategory,
} from './form.js';
import { catalog, DISTRICT, FURNITURE, goodForm, LAPTOPS, PHONES } from './testing.js';

import type { SellForm } from './form.js';

const check = (change: Partial<SellForm>) => checkForm({ ...goodForm, ...change }, catalog);
const rulesOf = (change: Partial<SellForm>) =>
  check(change).problems.map(({ field, rule }) => `${field}: ${rule}`);
const good = () => {
  const { body } = checkForm(goodForm, catalog);
  if (!body) throw new Error('The form should be fine');
  return { ...body, mediaIds: [] };
};

describe('parsePrice', () => {
  it.each([
    ['95', 9500],
    ['19.99', 1999],
    ['12,5', 1250],
    ['1,250', 125_000],
    ['1,250.50', 125_050],
    ['$ 40', 4000],
    ['٢٥٫٥', 2550],
    ['۱۲', 1200],
    ['', null],
    ['1.999', null],
    ['-5', null],
    ['12a', null],
  ])('%s → %s', (text, minor) => {
    expect(parsePrice(text)).toBe(minor);
  });
  it('writes amounts that it can read', () => {
    for (const minor of [1, 99, 1250, 125_000]) expect(parsePrice(priceText(minor))).toBe(minor);
  });
});

describe('checkForm', () => {
  it('makes the body of the request', () => {
    expect(check({})).toEqual({
      problems: [],
      body: expect.objectContaining({
        categoryId: PHONES,
        priceMinor: 9500,
        currency: 'USD',
        districtId: DISTRICT,
        landmarkText: null,
        attributes: { brand: 'samsung' },
        contactPrefs: { call: true, whatsapp: true, chat: false },
      }) as unknown,
    });
  });

  it.each<[string, Partial<SellForm>, string[]]>([
    [
      'nothing in it',
      { title: ' ', description: '', price: '' },
      ['price: needed', 'title: needed', 'description: needed'],
    ],
    ['a short title', { title: 'Phone' }, ['title: length']],
    ['a loud title', { title: 'SAMSUNG GALAXY PHONE' }, ['title: caps']],
    ['a number in the title', { title: 'Samsung 061 234 5678' }, ['title: phone']],
    [
      'only a number as text',
      { description: 'Call me: +252 61 234 5678' },
      ['description: shortWithoutContact'],
    ],
    ['a price of nothing', { price: '0' }, ['price: price']],
    [
      'too expensive here',
      { categoryId: FURNITURE, attributes: {}, price: '1000.01' },
      ['price: maxPrice'],
    ],
    ['a missing attribute', { attributes: {} }, ['attributes.brand: choose']],
    [
      'letters for a number',
      { categoryId: LAPTOPS, attributes: { brand: 'tecno', ram: 'x' } },
      ['attributes.ram: wholeNumber'],
    ],
    [
      'too much memory',
      { categoryId: LAPTOPS, attributes: { brand: 'tecno', ram: '65' } },
      ['attributes.ram: max'],
    ],
    [
      'a category with others below it',
      { categoryId: '019b0000-0000-7000-8000-000000000001' },
      ['category: chooseCategory'],
    ],
    ['no way to call', { call: false, whatsapp: false }, ['contact: contactWay']],
  ])('refuses %s', (_name, change, expected) => {
    expect(rulesOf(change)).toEqual(expected);
  });

  it('sends the landmark only when the seller wants to show it', () => {
    const landmark = 'Near KM4';
    expect(check({ landmark }).body?.landmarkText).toBeNull();
    expect(check({ landmark, showsLandmark: true }).body?.landmarkText).toBe(landmark);
  });

  it('a giveaway needs no price', () => {
    expect(check({ isFree: true, price: '', isNegotiable: true }).body).toMatchObject({
      priceMinor: 0,
      isFree: true,
      isNegotiable: false,
    });
  });

  it('does not complain about what an online listing had before', () => {
    const before = { ...good(), title: 'OLD LOUD TITLE', attributes: {} };
    const form = { ...goodForm, title: before.title, attributes: {}, price: '80' };
    const { body, problems } = checkForm(form, catalog, before);
    expect(problems).toEqual([]);
    expect(body && changesOf(before, { ...body, mediaIds: [] })).toEqual({ priceMinor: 8000 });
    expect(checkForm(form, catalog).problems).toHaveLength(2);
  });
});

it('another category keeps the answers that it asks for too', () => {
  const laptops = catalog.category(LAPTOPS);
  const furniture = catalog.category(FURNITURE);
  if (!laptops || !furniture) throw new Error('No such category');
  expect(withCategory(goodForm, laptops).attributes).toEqual({ brand: 'samsung' });
  expect(withCategory(goodForm, furniture).attributes).toEqual({});
});

it('sends only what has changed', () => {
  const saved = good();
  expect(changesOf(saved, { ...saved, attributes: { ...saved.attributes } })).toEqual({});
  expect(changesOf(saved, { ...saved, priceMinor: 8000 })).toEqual({ priceMinor: 8000 });
});

it('understands what the API complains about', () => {
  expect(
    problemsOfApi([
      { path: 'mediaIds.1', code: 'custom' },
      { path: 'mediaIds', code: 'stock_photo' },
      { path: 'categoryId', code: 'custom' },
      { path: 'attributes.brand', code: 'invalid_option' },
      { path: 'somethingNew', code: 'custom' },
    ]),
  ).toEqual({
    badPhotos: [1],
    problems: [
      { field: 'photos', rule: 'ownPhoto' },
      { field: 'category', rule: 'unavailable' },
      { field: 'attributes.brand', rule: 'check' },
    ],
  });
  expect(problemsOfApi(undefined)).toEqual({ problems: [], badPhotos: [] });
});

it.each(LOCALES)('%s: placeholders of the messages are the ones that are filled in', (locale) => {
  for (const text of Object.values(APP_MESSAGES[locale].sell.problems)) {
    for (const [, name] of text.matchAll(/\{(\w+)/g))
      expect(['min', 'max', 'price']).toContain(name);
  }
});
