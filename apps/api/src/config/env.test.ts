import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { EnvSchema, EnvValidationError, JSON_BODY_LIMIT_BYTES, loadConfig } from './env.js';
import { parseSigningKey } from './signing-key.js';

function pemOf(type: 'ed25519' | 'p256' | 'rsa' | 'p384'): string {
  const { privateKey } =
    type === 'ed25519'
      ? generateKeyPairSync('ed25519')
      : type === 'rsa'
        ? generateKeyPairSync('rsa', { modulusLength: 2048 })
        : generateKeyPairSync('ec', { namedCurve: type === 'p256' ? 'P-256' : 'P-384' });
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

const ED25519_PEM = pemOf('ed25519');
const SMS_PRODUCTION = {
  HORMUUD_SMS_URL: 'https://sms.example/send',
  HORMUUD_SMS_USERNAME: 'celis',
  HORMUUD_SMS_PASSWORD: 'pw',
  HORMUUD_SMS_SENDER_ID: 'Celis',
};
const EMAIL_PRODUCTION = {
  RESEND_API_KEY: 're_test',
  EMAIL_FROM: 'Celis <login@celis.so>',
  MAGIC_LINK_URL: 'https://celis.so/auth/email',
  ADMIN_MAGIC_LINK_URL: 'https://admin.celis.so/login/email',
  WEB_BASE_URL: 'https://celis.so/',
  MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.so',
};

const valid = {
  DATABASE_URL: 'postgresql://celis:pw@localhost:5432/celis?schema=public',
  REDIS_URL: 'redis://localhost:6379',
  MEILI_HOST: 'http://localhost:7700',
  MEILI_MASTER_KEY: 'a-master-key-of-16+chars',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESS_KEY: 'access',
  S3_SECRET_KEY: 'secret',
  S3_BUCKET_ORIGINALS: 'celis-media-originals',
  S3_BUCKET_PUBLIC: 'celis-media-public',
  JWT_PRIVATE_KEY: Buffer.from(ED25519_PEM).toString('base64'),
  JWT_KEY_ID: 'test-key-1',
  OTP_HMAC_SECRET: 'an-otp-hmac-secret-of-32-characters!',
  TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
} satisfies NodeJS.ProcessEnv;

function problemsOf(env: NodeJS.ProcessEnv): string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof EnvValidationError) return error.problems;
    throw error;
  }
  throw new Error('expected loadConfig to throw');
}

describe('loadConfig', () => {
  it('applies defaults to a minimal valid environment', () => {
    const config = loadConfig(valid);
    expect(config).toMatchObject({
      env: 'development',
      isProduction: false,
      host: '0.0.0.0',
      port: 3000,
      logLevel: 'info',
      trustProxy: false,
      corsOrigins: [],
      docsEnabled: true,
      bodyLimitBytes: JSON_BODY_LIMIT_BYTES,
    });
    expect(config.s3).toMatchObject({ region: 'auto', forcePathStyle: true });
    expect(config.s3.buckets).toEqual({
      originals: 'celis-media-originals',
      public: 'celis-media-public',
    });
  });

  it('caps JSON bodies at 100 KB', () => {
    expect(JSON_BODY_LIMIT_BYTES).toBe(102_400);
  });

  it('coerces numbers and booleans', () => {
    const config = loadConfig({
      ...valid,
      PORT: '8080',
      S3_FORCE_PATH_STYLE: '0',
    });
    expect(config.port).toBe(8080);
    expect(config.s3.forcePathStyle).toBe(false);
  });

  it('trusts the addresses of proxies, never everybody', () => {
    const trust = (TRUST_PROXY: string) => loadConfig({ ...valid, TRUST_PROXY }).trustProxy;
    expect(trust('0')).toBe(false);
    expect(trust('10.0.0.0/8, 2400:cb00::/32,192.0.2.1')).toEqual([
      '10.0.0.0/8',
      '2400:cb00::/32',
      '192.0.2.1',
    ]);
    for (const value of ['true', '2', 'yes', '10.0.0.0/33', '10.0.0.0/8/8', '*', 'loopback']) {
      expect(() => trust(value), value).toThrow('TRUST_PROXY');
    }
  });

  it('treats empty strings as unset', () => {
    expect(loadConfig({ ...valid, PORT: '', CORS_ORIGINS: '' }).port).toBe(3000);
  });

  it('parses the CORS allowlist', () => {
    const config = loadConfig({
      ...valid,
      CORS_ORIGINS: 'https://celis.so, https://admin.celis.so ,',
    });
    expect(config.corsOrigins).toEqual(['https://celis.so', 'https://admin.celis.so']);
  });

  it('rejects CORS entries that are not bare origins', () => {
    expect(problemsOf({ ...valid, CORS_ORIGINS: 'https://celis.so/' })).toEqual([
      expect.stringContaining('CORS_ORIGINS: "https://celis.so/" must be a bare origin'),
    ]);
    expect(problemsOf({ ...valid, CORS_ORIGINS: 'celis' })).toEqual([
      'CORS_ORIGINS: "celis" is not a valid origin',
    ]);
  });

  it('lists every problem at once, naming the variable but never its value', () => {
    const problems = problemsOf({
      ...valid,
      DATABASE_URL: undefined,
      REDIS_URL: 'http://localhost:6379',
      MEILI_MASTER_KEY: 'short-secret',
      PORT: '99999',
      NODE_ENV: 'staging',
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        'DATABASE_URL: is required',
        'REDIS_URL: must use redis: or rediss:',
        'MEILI_MASTER_KEY: must be at least 16 characters',
        expect.stringMatching(/^PORT: /),
        expect.stringMatching(/^NODE_ENV: /),
      ]),
    );
    expect(problems).toHaveLength(5);
    expect(problems.join('\n')).not.toContain('short-secret');
  });

  it('formats a readable message', () => {
    const error = new EnvValidationError(['A: is required', 'B: is required']);
    expect(error.message).toBe(
      'Invalid environment configuration (2 problems):\n  - A: is required\n  - B: is required',
    );
  });

  it('disables /docs in production and requires CORS, SMS, email and CDN settings there', () => {
    expect(problemsOf({ ...valid, NODE_ENV: 'production' })).toEqual([
      'WEB_BASE_URL: must be an https URL in production',
      'MEDIA_PUBLIC_BASE_URL: must be an https URL in production',
      'CORS_ORIGINS: must list at least one origin in production',
      expect.stringMatching(/^SMS providers: configure at least one/),
      'Email provider: set RESEND_API_KEY and EMAIL_FROM in production',
      'MAGIC_LINK_URL: must be an https URL in production',
      'ADMIN_MAGIC_LINK_URL: must be an https URL in production',
    ]);
    const config = loadConfig({
      ...valid,
      ...SMS_PRODUCTION,
      ...EMAIL_PRODUCTION,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://celis.so',
    });
    expect(config.isProduction).toBe(true);
    expect(config.docsEnabled).toBe(false);
  });
});

describe('auth config', () => {
  it('derives the JWT algorithm from the key and applies auth defaults', () => {
    const { auth } = loadConfig(valid);
    expect(auth.jwt).toMatchObject({
      algorithm: 'EdDSA',
      keyId: 'test-key-1',
      issuer: 'celis-api',
      audience: 'celis-app',
      accessTokenTtlSec: 900,
    });
    expect(auth.refreshTokenTtlDays).toBe(30);
    expect(auth.allowInternationalOtp).toBe(false);
  });

  it('requires the JWT key, key ID and a long OTP secret', () => {
    const problems = problemsOf({
      ...valid,
      JWT_PRIVATE_KEY: undefined,
      JWT_KEY_ID: 'bad id!',
      OTP_HMAC_SECRET: 'too-short',
    });
    expect(problems).toEqual([
      'JWT_PRIVATE_KEY: is required',
      expect.stringMatching(/^JWT_KEY_ID: /),
      'OTP_HMAC_SECRET: must be at least 32 characters',
    ]);
    expect(problems.join('\n')).not.toContain('too-short');
  });

  it('reports an unusable key without echoing it', () => {
    const problems = problemsOf({ ...valid, JWT_PRIVATE_KEY: 'bm90IGEga2V5' });
    expect(problems).toEqual([expect.stringMatching(/^JWT_PRIVATE_KEY: must be a PKCS#8 PEM/)]);
    expect(problems.join('\n')).not.toContain('bm90IGEga2V5');
  });
});

describe('TOTP_ENCRYPTION_KEY', () => {
  it('is needed in production only, and must be 32 bytes', () => {
    expect(loadConfig(valid).auth.totpKey).toEqual(Buffer.alloc(32, 7));
    const { TOTP_ENCRYPTION_KEY: _, ...without } = valid;
    expect(loadConfig(without).auth.totpKey).toBeNull();
    expect(problemsOf({ ...without, NODE_ENV: 'production' })).toContain(
      'TOTP_ENCRYPTION_KEY: is required in production',
    );
    const short = Buffer.alloc(16, 7).toString('base64');
    const problems = problemsOf({ ...valid, TOTP_ENCRYPTION_KEY: short });
    expect(problems).toEqual([expect.stringMatching(/^TOTP_ENCRYPTION_KEY: /)]);
    expect(problems.join()).not.toContain(short);
  });
});

describe('FCM_SERVICE_ACCOUNT', () => {
  it('is optional, also in production, and never echoed', () => {
    expect(loadConfig(valid).push.fcm).toBeNull();
    expect(problemsOf({ ...valid, NODE_ENV: 'production' }).join()).not.toContain('FCM');
    const problems = problemsOf({ ...valid, FCM_SERVICE_ACCOUNT: 'c2VjcmV0LXZhbHVl' });
    expect(problems).toEqual([expect.stringMatching(/^FCM_SERVICE_ACCOUNT: must be the JSON/)]);
    expect(problems.join()).not.toMatch(/c2VjcmV0|secret-value/);
  });
});

describe('parseSigningKey', () => {
  it('accepts Ed25519 (EdDSA) and P-256 (ES256), base64 or PEM with \\n escapes', () => {
    expect(parseSigningKey(Buffer.from(ED25519_PEM).toString('base64')).algorithm).toBe('EdDSA');
    expect(parseSigningKey(pemOf('p256').replaceAll('\n', '\\n')).algorithm).toBe('ES256');
  });

  it('refuses other key types', () => {
    expect(() => parseSigningKey(pemOf('rsa'))).toThrow('Ed25519 (EdDSA) or P-256 (ES256)');
    expect(() => parseSigningKey(pemOf('p384'))).toThrow('Ed25519 (EdDSA) or P-256 (ES256)');
    expect(() =>
      parseSigningKey('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----'),
    ).toThrow('could not be parsed');
  });
});

describe('SMS config', () => {
  it('enables the console provider by default outside production only', () => {
    expect(loadConfig(valid).sms.consoleEnabled).toBe(true);
    expect(loadConfig({ ...valid, SMS_CONSOLE_ENABLED: 'false' }).sms.consoleEnabled).toBe(false);
    expect(
      loadConfig({
        ...valid,
        ...SMS_PRODUCTION,
        ...EMAIL_PRODUCTION,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://celis.so',
      }).sms.consoleEnabled,
    ).toBe(false);
  });

  it('refuses the console provider in production', () => {
    expect(
      problemsOf({
        ...valid,
        ...SMS_PRODUCTION,
        ...EMAIL_PRODUCTION,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://celis.so',
        SMS_CONSOLE_ENABLED: 'true',
      }),
    ).toEqual(['SMS_CONSOLE_ENABLED: the console SMS provider is not allowed in production']);
  });

  it('disables adapters whose credentials are missing, and reports partial ones', () => {
    const sms = loadConfig({
      ...valid,
      ...SMS_PRODUCTION,
      TELESOM_SMS_URL: 'https://telesom.example/send',
      SMS_AGGREGATOR_FLAVOR: 'twilio',
      SMS_AGGREGATOR_URL: 'https://api.twilio.com',
      SMS_AGGREGATOR_API_KEY: 'token',
      SMS_AGGREGATOR_SENDER: 'Celis',
    }).sms;
    expect(sms.hormuud).toEqual({
      url: 'https://sms.example/send',
      username: 'celis',
      password: 'pw',
      senderId: 'Celis',
    });
    expect(sms.telesom).toBeNull();
    // Twilio needs the account SID in SMS_AGGREGATOR_USERNAME.
    expect(sms.aggregator).toBeNull();
    expect(sms.incomplete).toEqual(['telesom', 'aggregator']);
    expect(sms.timeoutMs).toBe(3000);
  });
});

describe('email config', () => {
  it('uses the console provider outside production and needs both Resend values', () => {
    expect(loadConfig(valid).email).toMatchObject({ consoleEnabled: true, resend: null });
    expect(loadConfig({ ...valid, RESEND_API_KEY: 're_x' }).email.resend).toBeNull();
    expect(loadConfig({ ...valid, ...EMAIL_PRODUCTION }).email.resend).toEqual({
      apiKey: 're_test',
      from: 'Celis <login@celis.so>',
    });
  });

  it('refuses the console provider in production', () => {
    expect(
      problemsOf({
        ...valid,
        ...SMS_PRODUCTION,
        ...EMAIL_PRODUCTION,
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://celis.so',
        EMAIL_CONSOLE_ENABLED: 'true',
      }),
    ).toEqual(['EMAIL_CONSOLE_ENABLED: the console email provider is not allowed in production']);
  });
});

describe('.env.example', () => {
  it('documents every variable the API reads', () => {
    const example = readFileSync(join(import.meta.dirname, '..', '..', '.env.example'), 'utf8');
    const documented = new Set(
      example
        .split('\n')
        .map((line) => /^([A-Z0-9_]+)=/.exec(line)?.[1])
        .filter((key): key is string => key !== undefined),
    );
    const missing = Object.keys(EnvSchema.shape).filter((key) => !documented.has(key));
    expect(missing).toEqual([]);
  });
});

describe('media configuration', () => {
  it('serves variants from the bucket and presigns against S3_ENDPOINT by default', () => {
    const config = loadConfig(valid);
    expect(config.media.publicBaseUrl).toBe('http://localhost:9000/celis-media-public');
    expect(config.s3.presignEndpoint).toBe('http://localhost:9000');
    expect(config.media.safety.http).toBeNull();
  });

  it('drops trailing slashes of the CDN address', () => {
    const config = loadConfig({ ...valid, MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.so/' });
    expect(config.media.publicBaseUrl).toBe('https://cdn.celis.so');
  });

  it('refuses the http safety provider without its URL and key', () => {
    expect(problemsOf({ ...valid, IMAGE_SAFETY_PROVIDER: 'http' })).toEqual([
      expect.stringContaining('IMAGE_SAFETY_PROVIDER'),
    ]);
  });
});
