import { otpSmsText } from '@celis/i18n';
import { LOCALES } from '@celis/i18n/locales';

import { toAppPath } from '../lib/links';

import { formatNational } from './phone-format';
import { codeInSms } from './sms-code';

test.each([
  ['6', '6'],
  ['612', '61 2'],
  ['612345', '61 234 5'],
  ['0612345678', '61 234 5678'],
  ['+252 61 234 5678', '61 234 5678'],
  ['00252612345678', '61 234 5678'],
  ['٦١٢٣٤٥٦٧٨', '61 234 5678'],
  ['61234567899', '61 234 5678'],
  ['', ''],
])('formats %p while typing', (typed, shown) => {
  expect(formatNational(typed)).toBe(shown);
});

test.each(LOCALES)('finds the code in our SMS: %s', (locale) => {
  expect(codeInSms(otpSmsText(locale, '042917', 5))).toBe('042917');
});

test('finds no code in other numbers', () => {
  expect(codeInSms('Call +252612345678 in 5 minutes')).toBeNull();
});

describe('links into the app', () => {
  const token = 'aB3_-'.repeat(12) + 'abcd';

  test.each([
    `https://celis.example/auth/email#token=${token}&purpose=login`,
    `https://celis.example/ar/auth/email#token=${token}`,
    `celis://auth/verify#token=${token}`,
    `celis-dev://auth/verify?token=${token}`,
  ])('%s', (url) => {
    expect(toAppPath(url)).toBe(`/email-link?token=${token}`);
  });

  test('a broken token opens the page, which then offers a new link', () => {
    expect(toAppPath('celis://auth/verify#token=short')).toBe('/email-link');
  });

  const id = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
  test.each([
    `https://celis.example/so/listing/${id}-samsung-galaxy-a14`,
    `https://celis.example/listing/${id}?utm_source=whatsapp`,
    `celis://listing/${id}`,
    `/ar/listing/${id}`,
  ])('%s opens the listing', (url) => {
    expect(toAppPath(url)).toBe(`/listing/${id}`);
  });

  test.each([
    '/settings',
    'https://celis.example/so/listing/not-an-id',
    'celis://settings',
    'celis-dev://expo-development-client/?url=x',
  ])('leaves %s alone', (url) => {
    expect(toAppPath(url)).toBe(url);
  });
});
