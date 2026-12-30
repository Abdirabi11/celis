import { readdirSync, statSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { isPrivatePath, safeNextPath, splitLocale } from './paths';
import { operatorHint } from './phone';

describe('operatorHint', () => {
  it.each([
    ['', null],
    ['6', null],
    ['61', 'Hormuud'],
    ['061 23', 'Hormuud'],
    ['+252 63 4', 'Telesom'],
    ['90 712 3456', 'Golis'],
    ['٦٥', 'Somtel'],
    ['64 123 4567', null], // mobile, but nobody knows whose
    ['12', null],
    ['hello', null],
    ['+44 7911 123456', null],
  ])('%j: %s', (typed, operator) => {
    expect(operatorHint(typed)).toBe(operator);
  });
});

describe('paths', () => {
  it('finds the language', () => {
    expect(splitLocale('/so')).toEqual({ locale: 'so', path: '/' });
    expect(splitLocale('/ar/account/profile')).toEqual({ locale: 'ar', path: '/account/profile' });
    expect(splitLocale('/fr/account')).toBeNull();
    expect(splitLocale('/')).toBeNull();
  });

  it('knows which pages need a sign-in', () => {
    expect(['/account', '/account/delete'].every(isPrivatePath)).toBe(true);
    expect(['/', '/accounting', '/terms/account'].some(isPrivatePath)).toBe(false);
  });

  it.each([
    ['/en/account/sessions?x=1', '/en/account/sessions?x=1'],
    ['/so', '/so'],
    ['https://evil.example/so', '/so/account'],
    ['//evil.example/so', '/so/account'],
    ['/\\evil.example', '/so/account'],
    ['/so/../..//evil.example', '/so/account'],
    ['/api/account/export', '/so/account'],
    ['/so/login?next=/so/login', '/so/account'],
    [['/so'], '/so/account'],
    [undefined, '/so/account'],
  ])('after signing in, %j leads to %s', (next, path) => {
    expect(safeNextPath(next, '/so/account')).toBe(path);
  });
});

it('all fonts together stay below 80 KB', () => {
  const folder = new URL('../fonts/', import.meta.url);
  const fonts = readdirSync(folder).filter((name) => name.endsWith('.woff2'));
  expect(fonts).toHaveLength(2);
  const bytes = fonts.reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0);
  expect(bytes).toBeLessThanOrEqual(80 * 1024);
});
