// Property-based tests: rules that hold for any input. When one fails, fast-check
// prints the smallest example and a seed to repeat it.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as contracts from './index.js';
import {
  capsRatio,
  containsContactInfo,
  CreateListingBodySchema,
  LISTING_RULES,
  maskPhone,
  parsePhone,
  SearchListingsQuerySchema,
  SOMALI_MOBILE_PREFIXES,
  textLength,
} from './index.js';

const RUNS = { numRuns: 2_000 };
const text = fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: 'grapheme' }), fc.string());

describe('phone numbers', () => {
  const national = fc
    .tuple(fc.constantFrom(...SOMALI_MOBILE_PREFIXES), fc.nat(9_999_999))
    .map(([{ prefix }, rest]) => `${prefix}${String(rest).padStart(7, '0')}`);
  const separators = fc.array(fc.constantFrom('', '', ' ', '-', '.', '(', ')', '\u00a0'), {
    minLength: 20,
    maxLength: 20,
  });
  const toArabic = (digits: string) =>
    digits.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));

  it('become the same number however they are written', async () => {
    await fc.assert(
      fc.property(
        national,
        fc.constantFrom('+252', '00252', '252', '0', '', '+2520'),
        separators,
        fc.boolean(),
        (number, start, gaps, arabic) => {
          const written = Array.from(start + number, (c, i) => c + (gaps[i] ?? '')).join('');
          const parsed = parsePhone(arabic ? toArabic(written) : written);
          expect(parsed).toMatchObject({ ok: true, e164: `+252${number}`, country: 'SO' });
        },
      ),
      RUNS,
    );
  });

  it('are refused or normalised for good, never half', async () => {
    const almost = fc.string({
      unit: fc.constantFrom(...'0 1 2 3 4 5 6 7 8 9 + - ( ) . ٠ ٥ ۹ a'.split(' '), ' '),
      maxLength: 24,
    });
    await fc.assert(
      fc.property(fc.oneof(text, almost), fc.boolean(), (input, allowInternational) => {
        const parsed = parsePhone(input, { allowInternational });
        if (!parsed.ok) return;
        expect(parsed.e164).toMatch(allowInternational ? /^\+[1-9]\d{7,14}$/ : /^\+252\d{9}$/);
        expect(parsePhone(parsed.e164, { allowInternational })).toEqual(parsed);
        // Masked numbers keep the prefix and two digits.
        expect(maskPhone(parsed.e164)).not.toContain(parsed.e164.slice(-5));
      }),
      { numRuns: 10_000 },
    );
  });
});

describe('search parameters', () => {
  const value = fc.oneof(text, fc.array(text, { maxLength: 4 }), fc.integer().map(String));
  const name = fc.oneof(
    fc.constantFrom(
      ...'q category city district price_min price_max condition sort limit'.split(' '),
    ),
    fc.constantFrom('attrs[brand]', 'attrs[__proto__]', 'attrs[constructor]', 'attrs', 'cursor'),
    text,
  );

  it('are refused, or within the limits', async () => {
    await fc.assert(
      fc.property(fc.dictionary(name, value, { maxKeys: 6 }), (query) => {
        const parsed = SearchListingsQuerySchema.safeParse(query);
        if (!parsed.success) return;
        const { q, limit, price_min: min, price_max: max, attrs } = parsed.data;
        expect(limit).toBeGreaterThanOrEqual(1);
        expect(limit).toBeLessThanOrEqual(50);
        expect(q?.length ?? 0).toBeLessThanOrEqual(100);
        for (const price of [min, max]) {
          if (price !== undefined) expect(Number.isSafeInteger(price) && price >= 0).toBe(true);
        }
        expect(Object.values(attrs).every(Array.isArray)).toBe(true);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      }),
      RUNS,
    );
  });
});

describe('new listings', () => {
  const words = fc
    .array(
      fc.oneof(text, fc.constantFrom('miis', 'TABLE', 'طاولة', '\u202e', '0612345678', '🪑')),
      {
        minLength: 1,
        maxLength: 10,
      },
    )
    .map((parts) => `table ${parts.join(' ')}`);
  const listing = fc.record({
    categoryId: fc.uuid(),
    cityId: fc.uuid(),
    title: words,
    description: words.map((some) => `Solid wood table. ${some}`),
    priceMinor: fc.integer({ min: -5, max: LISTING_RULES.maxPriceMinor + 5 }),
    isFree: fc.boolean(),
    condition: fc.constantFrom(...contracts.LISTING_CONDITIONS),
    landmarkText: fc.option(text),
    mediaIds: fc.array(fc.uuid(), { maxLength: 12 }),
  });

  it('follow every rule once they are accepted, and do not change a second time', async () => {
    let accepted = 0;
    await fc.assert(
      fc.property(listing, (body) => {
        const parsed = CreateListingBodySchema.safeParse(body);
        if (!parsed.success) return;
        accepted++;
        const { title, description, priceMinor, isFree, mediaIds } = parsed.data;
        expect(textLength(title)).toBeGreaterThanOrEqual(LISTING_RULES.titleMin);
        expect(textLength(title)).toBeLessThanOrEqual(LISTING_RULES.titleMax);
        expect(capsRatio(title)).toBeLessThanOrEqual(LISTING_RULES.titleMaxCapsRatio);
        expect(containsContactInfo(title, 'phone')).toBe(false);
        expect(title).not.toMatch(/[\p{Cc}\u200b-\u200f\u202a-\u202e]|^\s|\s$|\s\s/u);
        expect(textLength(description)).toBeLessThanOrEqual(LISTING_RULES.descriptionMax);
        expect(isFree).toBe(priceMinor === 0);
        expect(priceMinor).toBeGreaterThanOrEqual(0);
        expect(mediaIds.length).toBeLessThanOrEqual(LISTING_RULES.photosMax);
        expect(CreateListingBodySchema.parse(parsed.data)).toEqual(parsed.data);
      }),
      { numRuns: 5_000 },
    );
    expect(accepted).toBeGreaterThan(100);
  });
});

describe('request bodies', () => {
  const bodies = Object.entries(contracts as Record<string, unknown>).flatMap(
    ([name, value]): [string, z.ZodType][] =>
      name.endsWith('BodySchema') ? [[name, value as z.ZodType]] : [],
  );

  /** Paths of objects that take fields we do not know. */
  function looseObjects(schema: unknown, path = ''): string[] {
    if (typeof schema !== 'object' || schema === null) return [];
    const { properties, additionalProperties } = schema as Record<string, unknown>;
    const here = properties !== undefined && additionalProperties !== false ? [path || '/'] : [];
    return Object.entries(schema).reduce(
      (all, [key, child]) => [...all, ...looseObjects(child, `${path}/${key}`)],
      here,
    );
  }

  it('are found', () => {
    expect(bodies.length).toBeGreaterThan(25);
  });

  // Otherwise a field that must not be set from outside could slip in unnoticed.
  it.each(bodies)('%s refuses unknown fields at every level', (_name, schema) => {
    expect(looseObjects(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }))).toEqual(
      [],
    );
  });
});
