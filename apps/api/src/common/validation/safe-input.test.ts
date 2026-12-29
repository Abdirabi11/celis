import { describe, expect, it } from 'vitest';

import { AppError } from '../errors/app-error.js';

import { assertSafeInput, findInputProblem, MAX_INPUT_DEPTH } from './safe-input.js';

const nested = (levels: number) => {
  let value: unknown = 'x';
  for (let i = 0; i < levels; i++) value = [value];
  return value;
};

describe('findInputProblem', () => {
  it.each([
    undefined,
    null,
    1,
    'Miis alwaax ah\n\t"cusub" 🪑 طاولة',
    { a: [{ b: 'c' }], d: null },
    nested(MAX_INPUT_DEPTH),
  ])('accepts %j', (input) => {
    expect(findInputProblem(input)).toBeNull();
  });

  it.each([
    ['a\0', ''],
    [{ title: 'ok', list: ['ok', { text: '\0' }] }, 'list.1.text'],
    [{ title: 'half \ud83e' }, 'title'],
    [{ attributes: { 'a\0b': 1 } }, 'attributes'],
  ])('refuses %j, and says where', (input, path) => {
    expect(findInputProblem(input)?.path).toBe(path);
  });

  it('refuses deep values without overflowing the stack', () => {
    expect(findInputProblem(nested(MAX_INPUT_DEPTH + 1))?.message).toBe('is nested too deeply');
    expect(findInputProblem(nested(100_000))).not.toBeNull();
  });

  it('becomes a validation error', () => {
    expect(() => {
      assertSafeInput({ q: '\0' });
    }).toThrow(AppError);
  });
});
