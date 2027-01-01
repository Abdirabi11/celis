import { describe, expect, it } from 'vitest';

import { PhoneInputSchema } from './phone-input.js';
import {
  detectOperator,
  digitsOnly,
  formatPhone,
  maskPhone,
  operatorHint,
  parsePhone,
} from './phone.js';
import { OPERATORS, SOMALI_MOBILE_PREFIXES } from './somali-prefixes.data.js';

describe('parsePhone: accepted Somali formats', () => {
  it.each([
    '+252612345678',
    '+252 61 234 5678',
    '+252-61-234-5678',
    '+252 (61) 234.5678',
    '00252612345678',
    '252612345678',
    '0612345678',
    '612345678',
    ' 061 234 5678 ',
    '+2520612345678', // trunk 0 kept after the country code
    '+٢٥٢٦١٢٣٤٥٦٧٨', // Arabic-Indic digits
    '۰۶۱۲۳۴۵۶۷۸', // Eastern Arabic-Indic digits
    '+252\u00a061\u00a02345678', // non-breaking spaces
  ])('%j → +252612345678 (Hormuud)', (input) => {
    expect(parsePhone(input)).toEqual({
      ok: true,
      e164: '+252612345678',
      country: 'SO',
      operator: 'hormuud',
      nationalNumber: '612345678',
    });
  });
});

describe('parsePhone: operator detection', () => {
  it.each([
    ['+252612345678', 'hormuud'],
    ['+252771234567', 'hormuud'],
    ['+252634123456', 'telesom'],
    ['+252621234567', 'somtel'],
    ['+252651234567', 'somtel'],
    ['+252661234567', 'somtel'],
    ['+252907123456', 'golis'],
    ['+252681234567', 'somnet'],
    ['+252691234567', 'nationlink'],
    ['+252711234567', 'other'],
  ])('%s → %s', (input, operator) => {
    const parsed = parsePhone(input);
    expect(parsed.ok && parsed.operator).toBe(operator);
    expect(detectOperator(input)).toBe(operator);
  });

  it('covers every operator in the prefix table, with unique prefixes', () => {
    const prefixes = SOMALI_MOBILE_PREFIXES.map((row) => row.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    for (const row of SOMALI_MOBILE_PREFIXES) {
      expect(row.prefix).toMatch(/^\d{2}$/);
      expect(OPERATORS).toContain(row.operator);
    }
    for (const operator of OPERATORS) {
      expect(SOMALI_MOBILE_PREFIXES.some((row) => row.operator === operator)).toBe(true);
    }
  });
});

describe('parsePhone: rejected input', () => {
  it.each([
    ['', 'invalid_format'],
    ['not a phone', 'invalid_format'],
    ['+252 61 234 567a', 'invalid_format'],
    ['++252612345678', 'invalid_format'],
    ['612345678901234567', 'invalid_format'],
    ['+25261234567', 'not_mobile'], // 8 national digits
    ['+2526123456789', 'not_mobile'], // 10 national digits
    ['+252112345678', 'not_mobile'], // unassigned prefix 11
    ['+252512345678', 'not_mobile'], // landline-style range
    ['0123456789', 'not_mobile'],
  ])('%j → %s', (input, reason) => {
    expect(parsePhone(input)).toEqual({ ok: false, reason });
  });

  it('rejects international numbers unless allowed', () => {
    expect(parsePhone('+254712345678')).toEqual({ ok: false, reason: 'not_somali' });
    expect(parsePhone('0044 20 7946 0958')).toEqual({ ok: false, reason: 'not_somali' });
    expect(parsePhone('+254712345678', { allowInternational: true })).toEqual({
      ok: true,
      e164: '+254712345678',
      country: 'INTL',
      operator: 'international',
      nationalNumber: '254712345678',
    });
    expect(parsePhone('+0123456789', { allowInternational: true })).toEqual({
      ok: false,
      reason: 'invalid_format',
    });
  });

  it('still requires a Somali mobile range when international numbers are allowed', () => {
    expect(parsePhone('+252112345678', { allowInternational: true })).toEqual({
      ok: false,
      reason: 'not_mobile',
    });
  });
});

describe('formatting and masking', () => {
  it('formats Somali numbers for display', () => {
    expect(formatPhone('+252612345678')).toBe('+252 61 234 5678');
    expect(formatPhone('+254712345678')).toBe('+254712345678');
  });

  it('masks all but the operator prefix and the last two digits', () => {
    expect(maskPhone('+252612345678')).toBe('+252 61 ••• ••78');
    expect(maskPhone('+254712345678')).toBe('+254 ••• ••78');
    expect(maskPhone('123')).toBe('••••');
    expect(maskPhone('+252612345678')).not.toContain('2345');
  });

  it('bounds raw phone input', () => {
    expect(PhoneInputSchema.safeParse(' +252612345678 ').success).toBe(true);
    expect(PhoneInputSchema.safeParse('1'.repeat(40)).success).toBe(false);
  });
});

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

it('digitsOnly reads Arabic keyboards and drops the rest', () => {
  expect(digitsOnly('١٢٣-۴۵ 6')).toBe('123456');
});
