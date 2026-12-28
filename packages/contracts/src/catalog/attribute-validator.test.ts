import { describe, expect, it } from 'vitest';

import { AttributeSchemaSchema, DEFAULT_TEXT_MAX_LENGTH } from './attribute-schema.js';
import { validateAttributes } from './attribute-validator.js';

import type { AttributeSchema } from './attribute-schema.js';
import type { AttributeIssue } from './attribute-validator.js';

type Rules = Record<string, unknown>;

/** One attribute named "a"; parsed, so a test cannot use an impossible schema. */
function attr(type: AttributeSchema['type'], validation: Rules = {}, required = false) {
  return AttributeSchemaSchema.parse({
    key: 'a',
    label: 'A',
    required,
    filterable: false,
    unit: null,
    sortOrder: 0,
    type,
    ...(type === 'enum' || type === 'multi_enum'
      ? { options: ['s', 'm', 'l'].map((value) => ({ value, label: value.toUpperCase() })) }
      : { validation }),
  });
}

const check = (attribute: AttributeSchema, value: unknown) =>
  validateAttributes([attribute], { a: value });

function issuesOf(result: ReturnType<typeof validateAttributes>): AttributeIssue[] {
  if (result.ok) throw new Error('expected issues');
  return result.issues;
}

const TYPES = ['enum', 'multi_enum', 'int', 'decimal', 'bool', 'text'] as const;
const VALID = { enum: 'm', multi_enum: ['m'], int: 5, decimal: 1.5, bool: false, text: 'x' };

describe.each(TYPES)('%s: required and optional', (type) => {
  it('accepts a valid value either way', () => {
    for (const required of [true, false]) {
      expect(check(attr(type, {}, required), VALID[type])).toEqual({
        ok: true,
        value: { a: VALID[type] },
      });
    }
  });

  it.each([
    ['missing', {}],
    ['undefined', { a: undefined }],
    ['null', { a: null }],
    ['blank text', { a: '  ' }],
    ['an empty list', { a: [] }],
  ])('treats %s as not filled in', (_name, input) => {
    expect(validateAttributes([attr(type)], input)).toEqual({ ok: true, value: {} });
    expect(issuesOf(validateAttributes([attr(type, {}, true)], input))).toEqual([
      { path: 'a', code: 'required', message: 'is required' },
    ]);
  });
});

describe('wrong types are never converted', () => {
  it.each([
    ['enum', [1, true, ['m'], { m: 1 }]],
    ['multi_enum', ['m', 1, { 0: 'm' }]],
    ['int', ['5', 1.5, NaN, Infinity, 2 ** 53, true, [5]]],
    ['decimal', ['1.5', NaN, -Infinity, true, [1.5]]],
    ['bool', ['true', 1, 0, [true]]],
    ['text', [5, true, ['x'], { x: 1 }]],
  ] as const)('%s', (type, values) => {
    for (const value of values) {
      expect(issuesOf(check(attr(type), value)), JSON.stringify(value)).toEqual([
        expect.objectContaining({ path: 'a', code: 'invalid_type' }),
      ]);
    }
  });
});

describe('options', () => {
  it('rejects values that are not options, case-sensitively', () => {
    for (const value of ['xl', 'M', ' m']) {
      expect(issuesOf(check(attr('enum'), value))[0]?.code).toBe('invalid_option');
    }
    for (const value of [['m', 'xl'], [1], ['m', null], [['m']]]) {
      expect(issuesOf(check(attr('multi_enum'), value))[0]?.code).toBe('invalid_option');
    }
  });

  it('de-duplicates choices and puts them in option order', () => {
    expect(check(attr('multi_enum'), ['l', 's', 'l'])).toEqual({
      ok: true,
      value: { a: ['s', 'l'] },
    });
  });
});

describe.each(['int', 'decimal'] as const)('%s ranges', (type) => {
  const bounded = attr(type, { min: 0, max: 100 });

  it('includes both bounds', () => {
    for (const value of [0, 100]) expect(check(bounded, value).ok).toBe(true);
  });

  it('reports the broken bound', () => {
    expect(issuesOf(check(bounded, -1))).toEqual([
      { path: 'a', code: 'too_small', limit: 0, message: 'must be 0 or more' },
    ]);
    expect(issuesOf(check(bounded, 101))).toEqual([
      { path: 'a', code: 'too_big', limit: 100, message: 'must be 100 or less' },
    ]);
  });

  it('allows one-sided and no bounds', () => {
    expect(check(attr(type, { min: 1 }), 1_000_000).ok).toBe(true);
    expect(check(attr(type, { max: 1 }), -1_000_000).ok).toBe(true);
    expect(check(attr(type), -5).ok).toBe(true);
  });
});

describe('bool', () => {
  it('enforces mustBe in both directions', () => {
    expect(check(attr('bool', { mustBe: true }), true).ok).toBe(true);
    expect(issuesOf(check(attr('bool', { mustBe: true }), false))).toEqual([
      { path: 'a', code: 'not_allowed', message: 'must be true' },
    ]);
    expect(issuesOf(check(attr('bool', { mustBe: false }), true))[0]?.code).toBe('not_allowed');
  });
});

describe('text', () => {
  it('trims, and measures characters rather than UTF-16 units', () => {
    const three = attr('text', { minLength: 2, maxLength: 3 });
    expect(check(three, '  abc ')).toEqual({ ok: true, value: { a: 'abc' } });
    expect(check(three, '📱📱📱').ok).toBe(true);
    expect(issuesOf(check(three, 'a'))[0]).toMatchObject({ code: 'too_short', limit: 2 });
    expect(issuesOf(check(three, 'abcd'))[0]).toMatchObject({ code: 'too_long', limit: 3 });
  });

  it('has a default maximum', () => {
    expect(check(attr('text'), 'x'.repeat(DEFAULT_TEXT_MAX_LENGTH)).ok).toBe(true);
    expect(issuesOf(check(attr('text'), 'x'.repeat(DEFAULT_TEXT_MAX_LENGTH + 1)))[0]?.code).toBe(
      'too_long',
    );
  });
});

describe('the whole object', () => {
  it.each([null, undefined, 'x', 5, [], [{ a: 1 }]])('rejects %j', (input) => {
    expect(issuesOf(validateAttributes([], input))).toEqual([
      { path: '', code: 'invalid_type', message: 'must be an object' },
    ]);
  });

  it('rejects unknown keys, even empty ones and names from Object.prototype', () => {
    const input = JSON.parse('{"b":1,"c":null,"constructor":"x","__proto__":{"a":"m"}}') as unknown;
    expect(
      issuesOf(validateAttributes([attr('enum')], input)).map((i) => [i.path, i.code]),
    ).toEqual([
      ['b', 'unknown_attribute'],
      ['c', 'unknown_attribute'],
      ['constructor', 'unknown_attribute'],
      ['__proto__', 'unknown_attribute'],
    ]);
  });

  it('does not find an attribute on the prototype', () => {
    const attribute = { ...attr('text', {}, true), key: 'toString' };
    expect(issuesOf(validateAttributes([attribute], {}))[0]?.code).toBe('required');
  });

  it('reports every problem at once', () => {
    const schema = [
      { ...attr('int', { max: 1 }), key: 'n' },
      { ...attr('text', {}, true), key: 't' },
    ];
    expect(issuesOf(validateAttributes(schema, { n: 2, z: 1 })).map((i) => i.path)).toEqual([
      'n',
      't',
      'z',
    ]);
  });

  it('accepts an empty object for a category without attributes', () => {
    expect(validateAttributes([], {})).toEqual({ ok: true, value: {} });
  });
});

describe('AttributeSchemaSchema', () => {
  it('refuses misspelt rules', () => {
    expect(() => attr('text', { maxLenght: 5 })).toThrow();
  });
});
