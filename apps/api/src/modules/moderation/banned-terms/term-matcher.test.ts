import { describe, expect, it } from 'vitest';

import { createTermMatcher } from './term-matcher.js';

const match = createTermMatcher([
  { kind: 'literal', pattern: 'gun', action: 'block' },
  { kind: 'literal', pattern: 'id card', action: 'block' },
  { kind: 'literal', pattern: 'c++ (x)', action: 'review' },
  { kind: 'literal', pattern: 'سلاح', action: 'block' },
]);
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
