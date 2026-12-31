import { describe, expect, it } from 'vitest';

import { containsContactInfo, stripContactInfo } from './contact-info.js';
import {
  capsRatio,
  CreateListingBodySchema,
  LISTING_RULES,
  ListingDescriptionSchema,
  ListingTitleSchema,
  UpdateListingBodySchema,
} from './listings.js';

describe('stripContactInfo', () => {
  it.each([
    ['Call 0612345678 now', 'Call now', ['phone']],
    ['Call 061 234 5678 now', 'Call now', ['phone']],
    ['Wac 0 6 1 2 3 4 5 6 7 8', 'Wac', ['phone']],
    ['Wac 0.61-23.45-678 hadda', 'Wac hadda', ['phone']],
    ['tel +252 61 2345678.', 'tel .', ['phone']],
    ['tel 00252612345678', 'tel', ['phone']],
    ['tel 252-63-4567890', 'tel', ['phone']],
    ['tel 61 234 5678 ok', 'tel ok', ['phone']],
    ['tel 612 345 678 ok', 'tel ok', ['phone']],
    ['اتصل ٠٦١٢٣٤٥٦٧٨ الآن', 'اتصل الآن', ['phone']],
    ['UK +44 7700 900123', 'UK', ['phone']],
    ['see https://example.com/x?y=1 ok', 'see ok', ['link']],
    ['see www.shop.so ok', 'see ok', ['link']],
    ['see MyShop.com ok', 'see ok', ['link']],
    ['chat wa.me/252612345678 ok', 'chat ok', ['link']],
    ['chat https://chat.whatsapp.com/AbC ok', 'chat ok', ['link']],
    ['t.me/seller', '', ['link']],
    ['mail me@example.com ok', 'mail ok', ['email']],
    ['a@b.so 0612345678 celis.com', '', ['email', 'link', 'phone']],
  ])('%j → %j', (input, text, found) => {
    expect(stripContactInfo(input)).toEqual({ text, found });
  });

  it.each([
    'iPhone 13 Pro 256GB, battery 88%',
    'Storage 64 128 256 GB available',
    'Price was 1200 now 900, bought in 2023',
    'Works well.so call me in the app',
    'Size 42/43, ram 8/16',
    'ISBN 9780141439518',
    'IMEI 356938035643809',
    'Samsung TV 55in 3840x2160 60Hz',
    'Koob 3.5/5 xaalad fiican',
  ])('leaves %j alone', (text) => {
    expect(stripContactInfo(text)).toEqual({ text, found: [] });
  });

  it('keeps line breaks and removes every occurrence', () => {
    expect(stripContactInfo('one 0612345678\ntwo 0615555555 x').text).toBe('one\ntwo x');
  });

  it('stays fast on hostile input', () => {
    const started = performance.now();
    stripContactInfo('0 6 '.repeat(5000));
    stripContactInfo('a.'.repeat(10_000));
    stripContactInfo('+2'.repeat(10_000));
    stripContactInfo('a'.repeat(20_000));
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it('can look for one kind', () => {
    expect(containsContactInfo('www.x.com', 'phone')).toBe(false);
    expect(containsContactInfo('www.x.com')).toBe(true);
  });
});

describe('title', () => {
  const ok = (title: string) => ListingTitleSchema.safeParse(title).success;

  it('has 10 to 70 characters after tidying, counted as people see them', () => {
    expect(ok('a'.repeat(9))).toBe(false);
    expect(ok('a'.repeat(10))).toBe(true);
    expect(ok('a'.repeat(70))).toBe(true);
    expect(ok('a'.repeat(71))).toBe(false);
    expect(ok('📱'.repeat(10))).toBe(true);
    expect(ok('ab       cd       ')).toBe(false);
    expect(ListingTitleSchema.parse('  Samsung \n Galaxy\u200B  A15 ')).toBe('Samsung Galaxy A15');
  });

  it('has at most 50% capitals', () => {
    expect(ok('IPHONE 13 PRO MAX')).toBe(false);
    expect(ok('ABCDEabcde')).toBe(true);
    expect(ok('ABCDEFabcde')).toBe(false);
    expect(ok('هاتف سامسونج جديد')).toBe(true);
    expect(capsRatio('1234 !')).toBe(0);
  });

  it('has no phone number, also not a disguised one', () => {
    expect(ok('Samsung A15 0612345678')).toBe(false);
    expect(ok('Samsung A15 06 12 34 56 78')).toBe(false);
    expect(ok('Samsung 061\u200B2345678')).toBe(false);
    expect(ok('هاتف جديد ٠٦١٢٣٤٥٦٧٨')).toBe(false);
  });
});

describe('description', () => {
  it('has 20 to 4,000 characters and keeps paragraphs', () => {
    const ok = (text: string) => ListingDescriptionSchema.safeParse(text).success;
    expect(ok('a'.repeat(19))).toBe(false);
    expect(ok('a'.repeat(20))).toBe(true);
    expect(ok('a'.repeat(4000))).toBe(true);
    expect(ok('a'.repeat(4001))).toBe(false);
    expect(ListingDescriptionSchema.parse('first  line here\r\n\n\n\nsecond line')).toBe(
      'first line here\n\nsecond line',
    );
  });
});

describe('CreateListingBodySchema', () => {
  const id = '019b0000-0000-7000-8000-000000000001';
  const body = {
    categoryId: id,
    title: 'Samsung Galaxy A15',
    description: 'Used for one year, works well.',
    priceMinor: 12_000,
    condition: 'good',
    cityId: id,
  };
  const ok = (over: object) => CreateListingBodySchema.safeParse({ ...body, ...over }).success;

  it('fills in the defaults', () => {
    expect(CreateListingBodySchema.parse(body)).toMatchObject({
      currency: 'USD',
      isFree: false,
      contactPrefs: { call: true, whatsapp: true, chat: false },
      mediaIds: [],
      attributes: {},
      districtId: null,
    });
  });

  it('allows price 0 only for giveaways, and giveaways only at 0', () => {
    expect(ok({ priceMinor: 0 })).toBe(false);
    expect(ok({ priceMinor: 0, isFree: true })).toBe(true);
    expect(ok({ isFree: true })).toBe(false);
    expect(ok({ priceMinor: undefined })).toBe(false);
    expect(ok({ priceMinor: -1 })).toBe(false);
    expect(ok({ priceMinor: 9.99 })).toBe(false);
    expect(ok({ priceMinor: LISTING_RULES.maxPriceMinor + 1 })).toBe(false);
  });

  it('checks condition, contact options and photos', () => {
    expect(ok({ condition: 'broken' })).toBe(false);
    expect(ok({ contactPrefs: { call: false, whatsapp: false } })).toBe(false);
    expect(ok({ contactPrefs: { call: true, whatsapp: false } })).toBe(true);
    expect(ok({ contactPrefs: { call: true, whatsapp: true, chat: true } })).toBe(false);
    const ids = Array.from({ length: 11 }, (_, i) => id.slice(0, -2) + String(10 + i));
    expect(ok({ mediaIds: ids.slice(0, 10) })).toBe(true);
    expect(ok({ mediaIds: ids })).toBe(false);
    expect(ok({ mediaIds: [id, id] })).toBe(false);
  });

  it('PATCH takes any subset, but not nothing', () => {
    expect(UpdateListingBodySchema.parse({ priceMinor: 5 })).toEqual({ priceMinor: 5 });
    expect(UpdateListingBodySchema.safeParse({}).success).toBe(false);
  });
});

describe('issues name the rule that was broken, for apps to translate', () => {
  const rulesOf = (schema: { safeParse: (value: unknown) => unknown }, value: unknown) => {
    const { error } = schema.safeParse(value) as {
      error?: { issues: { params?: { rule?: string } }[] };
    };
    return error?.issues.map(({ params }) => params?.rule);
  };
  it.each([
    ['short', ['length']],
    ['SAMSUNG GALAXY PHONE', ['caps']],
    ['Samsung 061 234 5678', ['phone']],
    ['Samsung Galaxy A14', undefined],
  ])('title %s → %j', (title, rules) => {
    expect(rulesOf(ListingTitleSchema, title)).toEqual(rules);
  });
  it('contact, photos', () => {
    const photo = '019b0000-0000-7000-8000-000000000001';
    expect(
      rulesOf(UpdateListingBodySchema, {
        contactPrefs: { call: false, whatsapp: false },
        mediaIds: [photo, photo],
      }),
    ).toEqual(['contact_way', 'repeated_photo']);
  });
});
