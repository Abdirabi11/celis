import { describe, expect, it } from 'vitest';

import { createTermLocator, createTermMatcher } from './term-matcher.js';

const TERMS = [
  { kind: 'literal', pattern: 'gun', action: 'block' },
  { kind: 'literal', pattern: 'id card', action: 'block' },
  { kind: 'literal', pattern: 'c++ (x)', action: 'review' },
  { kind: 'literal', pattern: 'سلاح', action: 'block' },
] as const;
const match = createTermMatcher(TERMS);
const found = (text: string) => match(text).map((term) => term.pattern);

describe('createTermMatcher', () => {
  it.each([
    ['GUN dealer', ['gun']],
    ['my-gun!', ['gun']],
    ['ID   Card seller', ['id card']],
    ['بيع سلاح هنا', ['سلاح']],
    ['c++ (x)', ['c++ (x)']],
  ])('finds terms in %j', (text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it.each(['Gunnar', 'begun', 'gun5', 'Hodan Cali', 'السلاحف'])('ignores %j', (text) => {
    expect(found(text)).toEqual([]);
  });
});

describe('createTermLocator', () => {
  const locate = createTermLocator(TERMS);
  it.each([
    ['A GUN and a gun.', ['GUN', 'gun']],
    ['An ID \n\n  Card, really', ['ID \n\n  Card']],
    // "İ" becomes two characters in lower case.
    ['İİİ gun 📱 gun', ['gun', 'gun']],
    ['بيع سلاح هنا', ['سلاح']],
    ['begun', []],
  ])('finds the exact place in %j', (text, expected) => {
    expect(locate(text).map(({ start, end }) => text.slice(start, end))).toEqual(expected);
  });
});
