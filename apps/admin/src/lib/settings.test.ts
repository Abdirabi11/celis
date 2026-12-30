import { expect, it } from 'vitest';

import { fromCents, nameIn, toCents, toNumber, toSlug } from './settings';

it.each([
  ['250', 25_000],
  ['1,250.5', 125_050],
  ['0.05', 5],
  [' ', null],
  ['1.234', undefined],
  ['-5', undefined],
  ['free', undefined],
])('"%s" is %s cents', (text, cents) => {
  expect(toCents(text)).toBe(cents);
});

it('writes cents the way they are typed', () => {
  expect([null, 25_000, 125_050, 5].map(fromCents)).toEqual(['', '250', '1250.50', '0.05']);
});

it('makes names for addresses and keys', () => {
  expect(toSlug('  Cables & Chargers! ')).toBe('cables-chargers');
  expect(toSlug('Café RAM (GB)', '_')).toBe('cafe_ram_gb');
  expect(toSlug('كتب')).toBe('');
});

it('reads numbers strictly', () => {
  expect(toNumber(' 1.5 ')).toBe(1.5);
  expect(toNumber('')).toBeNull();
  expect(toNumber('1x')).toBeNaN();
});

it('falls back to Somali', () => {
  const names = { so: 'Buugaag', en: null, ar: 'كتب' };
  expect(nameIn(names, 'en')).toBe('Buugaag');
  expect(nameIn(names, 'ar')).toBe('كتب');
});
