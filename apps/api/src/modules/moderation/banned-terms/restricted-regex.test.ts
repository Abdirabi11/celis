import { describe, expect, it } from 'vitest';

import { compileRestrictedRegex } from './restricted-regex.js';
import { createTermMatcher } from './term-matcher.js';

const isOk = (pattern: string) => compileRestrictedRegex(pattern).ok;

describe('compileRestrictedRegex', () => {
  it.each([
    ['(a+)+', 'nested, unlimited'],
    ['(a|a)*b', 'overlapping alternatives'],
    ['ab.*cd', 'unlimited'],
    ['ab{2,}', 'no upper limit'],
    ['ab{1,100}', 'too many repetitions'],
    ['(?:aa|a){1,20}b', 'exponential, with limits'],
    [`${'a?'.repeat(12)}${'a'.repeat(12)}`, 'exponential, without groups'],
    ['a{1,20}a{1,20}a{1,20}', 'polynomial'],
    ['(ab)\\1', 'back-reference'],
    ['(?=ab)ab', 'look-ahead'],
    ['(?<!x)ab', 'look-behind'],
    ['(?<n>ab)', 'named group'],
    ['^ab$', 'anchors'],
    ['\\bab', 'word edge'],
    ['a??bc', 'repeated repetition'],
  ])('refuses %s (%s)', (pattern) => {
    expect(isOk(pattern)).toBe(false);
  });

  it.each(['.{5}', '[a-z]{3,8}', '\\p{L}\\p{L}', 'gun|.', '(?:gun)?', '[^x]{4}', 'a'])(
    'refuses %s, which would match nearly every text',
    (pattern) => {
      expect(isOk(pattern)).toBe(false);
    },
  );

  it.each([
    '(ab',
    'ab)',
    '[ab',
    '[]ab',
    'ab|',
    'ab{x}',
    '\\',
    'ab{',
    '[z-a]bc',
    'ab]',
    '\\p{Lu}ab',
  ])('refuses %s, which is not complete', (pattern) => {
    expect(isOk(pattern)).toBe(false);
  });

  it.each([
    ['g[u4]n(?:s|ner)?', ['Guns for sale', 'a G4NNER'], ['begun', 'gunshot']],
    ['ak[- ]?47', ['AK 47', 'ak-47', 'AK47'], ['ak--47']],
    ['Q[aA]{1,3}t', ['qat', 'QAAAT'], ['qaaaat']],
    ['سلاح(?:ي|نا)?', ['بيع سلاحنا'], ['السلاح']],
    ['c\\+\\+ [a-c]', ['C++ b'], ['c++ d']],
    ['usd \\d{2,3}', ['USD 250'], ['usd 1']],
    ['ab[\\]\\-x]', ['ab]', 'ab-'], ['aby']],
  ])('finds %s', (pattern, yes, no) => {
    const match = createTermMatcher([{ kind: 'regex', pattern, action: 'block' }]);
    for (const text of yes) expect(match(text), text).toHaveLength(1);
    for (const text of no) expect(match(text), text).toHaveLength(0);
  });

  it('stays fast with the worst pattern that is allowed', () => {
    const pattern = 'a{1,14}a{1,14}b';
    expect(isOk(pattern)).toBe(true);
    const match = createTermMatcher([{ kind: 'regex', pattern, action: 'block' }]);
    const text = `${'a'.repeat(28)}c `.repeat(170); // about as long as a description can be
    const start = performance.now();
    match(text);
    expect(performance.now() - start).toBeLessThan(250);
  });
});

it('leaves out a stored pattern that is no longer valid', () => {
  const match = createTermMatcher([
    { kind: 'regex', pattern: '(a+)+b', action: 'block' },
    { kind: 'literal', pattern: 'gun', action: 'block' },
  ]);
  expect(match('aab gun').map((term) => term.pattern)).toEqual(['gun']);
});
