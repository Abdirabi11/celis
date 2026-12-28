import { describe, expect, it } from 'vitest';

import { normalizeSomaliPhone, parseSeedEnv } from './env.js';

const DB = 'postgresql://celis:secret@localhost:5432/celis';

describe('normalizeSomaliPhone', () => {
  it.each([
    ['+252 61 234 5678', '+252612345678'],
    ['00252-61-234-5678', '+252612345678'],
    ['252612345678', '+252612345678'],
    ['(+252) 63.123.4567', '+252631234567'],
    ['0612345678', '+252612345678'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeSomaliPhone(input)).toBe(expected);
  });

  it.each(['+254712345678', '+252151234567', '+252', '+2526123456789012', 'not a phone'])(
    'rejects %s',
    (input) => {
      expect(() => normalizeSomaliPhone(input)).toThrow(/Somali number/);
    },
  );
});

describe('parseSeedEnv', () => {
  it('needs only DATABASE_URL; admin values are optional', () => {
    expect(parseSeedEnv({ DATABASE_URL: DB })).toEqual({
      databaseUrl: DB,
      admin: { phone: undefined, email: undefined },
    });
  });

  it('treats empty admin values as unset', () => {
    expect(
      parseSeedEnv({ DATABASE_URL: DB, SEED_ADMIN_PHONE: '', SEED_ADMIN_EMAIL: '  ' }).admin,
    ).toEqual({ phone: undefined, email: undefined });
  });

  it('normalises the admin phone and email', () => {
    const env = parseSeedEnv({
      DATABASE_URL: DB,
      SEED_ADMIN_PHONE: '+252 61 000 0000',
      SEED_ADMIN_EMAIL: ' Admin@Example.COM ',
    });
    expect(env.admin).toEqual({ phone: '+252610000000', email: 'admin@example.com' });
  });

  it('reports every problem at once', () => {
    expect(() =>
      parseSeedEnv({
        DATABASE_URL: 'mysql://x',
        SEED_ADMIN_PHONE: '123',
        SEED_ADMIN_EMAIL: 'nope',
      }),
    ).toThrow(/postgresql:\/\/ URL[\s\S]*Somali number[\s\S]*email/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => parseSeedEnv({})).toThrow(/DATABASE_URL is required/);
  });
});
