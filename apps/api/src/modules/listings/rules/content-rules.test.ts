import { describe, expect, it } from 'vitest';

import {
  checkAgainstCategory,
  checkChanges,
  currentValues,
  sanitizeText,
  searchableText,
} from './content-rules.js';

import type { ListingCategory } from '../../categories/index.js';

const category: ListingCategory = {
  rules: {
    acceptsListings: true,
    minPriceMinor: 0n,
    maxPriceMinor: 50_000n,
    ttlDays: 30,
    requiresReview: false,
    reviewAbovePriceMinor: null,
  },
  attributes: [
    {
      key: 'model',
      type: 'text',
      label: 'Model',
      required: true,
      filterable: false,
      unit: null,
      sortOrder: 0,
      validation: {},
    },
  ],
};
const listing = { attributes: { model: 'A15' }, priceMinor: 100n, isFree: false };
const paths = (result: { issues: { path: string }[] }) => result.issues.map((i) => i.path);

describe('sanitizeText', () => {
  it('strips contact details from every text and says so', () => {
    expect(
      sanitizeText({
        title: 'Samsung A15 www.shop.com',
        description: 'Works well, call 0612345678 or a@b.com today',
        landmarkText: '0612345678',
      }),
    ).toEqual({
      text: {
        title: 'Samsung A15',
        description: 'Works well, call or today',
        landmarkText: null,
      },
      removed: true,
      issues: [],
    });
  });

  it('leaves clean and missing texts alone', () => {
    const text = { title: 'Samsung Galaxy A15' };
    expect(sanitizeText(text)).toEqual({ text, removed: false, issues: [] });
  });

  it('refuses texts that were little more than contact details', () => {
    const result = sanitizeText({
      title: 'TV https://a.com',
      description: 'call +252 61 2345678 please',
    });
    expect(paths(result)).toEqual(['title', 'description']);
  });
});

describe('checkAgainstCategory', () => {
  it('accepts a matching listing', () => {
    expect(checkAgainstCategory(category, listing)).toEqual({
      attributes: { model: 'A15' },
      issues: [],
    });
  });

  it('refuses unknown, inactive and parent categories', () => {
    const closed = { ...category, rules: { ...category.rules, acceptsListings: false } };
    expect(paths(checkAgainstCategory(null, listing))).toEqual(['categoryId']);
    expect(paths(checkAgainstCategory(closed, listing))).toEqual(['categoryId']);
  });

  it('checks price bounds and the giveaway flag', () => {
    const check = (over: object) => paths(checkAgainstCategory(category, { ...listing, ...over }));
    expect(check({ priceMinor: 50_000n })).toEqual([]);
    expect(check({ priceMinor: 50_001n })).toEqual(['priceMinor']);
    expect(check({ priceMinor: 0n })).toEqual(['priceMinor']);
    expect(check({ priceMinor: 0n, isFree: true })).toEqual([]);
    expect(check({ isFree: true })).toEqual(['priceMinor']);
  });

  it('checks attributes, including contact details hidden in them', () => {
    const check = (attributes: object) =>
      paths(checkAgainstCategory(category, { ...listing, attributes }));
    expect(check({})).toEqual(['attributes.model']);
    expect(check({ model: 'A15', x: 1 })).toEqual(['attributes.x']);
    expect(check({ model: 'A15 0612345678' })).toEqual(['attributes.model']);
  });
});

describe('searchableText', () => {
  it('contains all texts without joining words of different fields', () => {
    const text = searchableText({
      title: 'my id',
      description: 'card holder',
      landmarkText: null,
      attributes: { model: 'x', dual: true },
    });
    expect(text).not.toMatch(/id\s+card/);
    expect(text).toContain('x');
  });
});

describe('checkChanges', () => {
  const nothing = { category: false, attributes: false, price: false };
  // Saved before "model" was required and "colour" was removed, and before the price limit.
  const old = { attributes: { colour: 'red' }, priceMinor: 90_000n, isFree: false };
  const check = (changed: object, over: object = {}) =>
    checkChanges(category, { ...old, ...over }, { ...nothing, ...changed });

  it('leaves alone what stays, also in a closed category', () => {
    const kept = { attributes: { colour: 'red' }, issues: [] };
    expect(check({})).toEqual(kept);
    const closed = { ...category, rules: { ...category.rules, acceptsListings: false } };
    expect(checkChanges(closed, old, nothing)).toEqual(kept);
  });

  it('checks what changes', () => {
    expect(paths(check({ price: true }))).toEqual(['priceMinor']);
    expect(paths(check({ attributes: true }))).toEqual(['attributes.model', 'attributes.colour']);
    expect(check({ attributes: true }, { attributes: { model: ' A15 ' } })).toEqual({
      attributes: { model: 'A15' },
      issues: [],
    });
  });

  it('checks everything for another category', () => {
    expect(paths(check({ category: true }))).toHaveLength(3);
    expect(paths(checkChanges(null, old, nothing))).toEqual(['categoryId']);
  });
});

it('currentValues drops what the form does not show any more', () => {
  expect(currentValues(category.attributes, { model: 'A15', colour: 'red' })).toEqual({
    model: 'A15',
  });
  expect(currentValues([], null)).toBeNull();
});
