import { describe, expect, it } from 'vitest';

import { changesOf } from './catalog-edit.js';
import { checkSameIds, parentProblem, subtree } from './categories-admin.service.js';
import { localized, perLocale } from './localized.js';

// a ─ b ─ c, and d ─ e
const tree = [
  { id: 'a', parentId: null },
  { id: 'b', parentId: 'a' },
  { id: 'c', parentId: 'b' },
  { id: 'd', parentId: null },
  { id: 'e', parentId: 'd' },
];

describe('parentProblem', () => {
  it.each([
    // New categories.
    [null, null, null],
    ['b', null, null],
    ['c', null, 'too_deep'],
    ['x', null, 'unknown'],
    // Moves.
    [null, 'c', null],
    ['a', 'e', null],
    ['b', 'e', null],
    ['b', 'd', 'too_deep'],
    ['a', 'd', null],
    ['c', 'a', 'cycle'],
    ['a', 'a', 'cycle'],
  ])('under %s, moving %s: %s', (parentId, movedId, problem) => {
    expect(parentProblem(tree, parentId, movedId)).toBe(problem);
  });
});

it('subtree is the category and everything below it', () => {
  expect(subtree(tree, 'a')).toEqual(['a', 'b', 'c']);
  expect(subtree(tree, 'e')).toEqual(['e']);
});

it('checkSameIds accepts only another order of the same', () => {
  expect(() => {
    checkSameIds(['a', 'b'], ['b', 'a']);
  }).not.toThrow();
  for (const ids of [['a'], ['a', 'c'], ['a', 'b', 'c']]) {
    expect(() => {
      checkSameIds(['a', 'b'], ids);
    }).toThrow('The list has changed');
  }
});

describe('changesOf', () => {
  it('has the changed fields only', () => {
    const before = { icon: 'car', names: { so: 'A', en: null }, days: 30 };
    expect(
      changesOf(before, { icon: 'bus', names: { en: null, so: 'A' }, days: undefined }),
    ).toEqual({ before: { icon: 'car' }, after: { icon: 'bus' } });
  });

  it('knows lists by their order', () => {
    expect(changesOf({ options: ['a', 'b'] }, { options: ['a', 'b'] })).toBeNull();
    expect(changesOf({ options: ['a', 'b'] }, { options: ['b', 'a'] })).not.toBeNull();
    expect(changesOf({ center: null }, { center: { lat: 1, lng: 2 } })).not.toBeNull();
  });
});

it('names go to one row per language and back', () => {
  const names = { so: 'Buugaag', en: null, ar: 'كتب' };
  const rows = perLocale(names);
  expect(rows).toEqual([
    { locale: 'so', name: 'Buugaag' },
    { locale: 'ar', name: 'كتب' },
  ]);
  expect(localized(rows, 'books')).toEqual(names);
  expect(localized([], 'books').so).toBe('books');
});
