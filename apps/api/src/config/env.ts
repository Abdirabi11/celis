import { isIP } from 'node:net';

import { z } from 'zod';

import type { MagicLinkApp } from '@celis/contracts';

import { parseServiceAccount } from './service-account.js';
import { parseSigningKey } from './signing-key.js';

import type { ServiceAccount } from './service-account.js';
import type { SigningKey } from './signing-key.js';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const url = (protocols: readonly string[]) =>
  z.url().refine((value) => protocols.includes(new URL(value).protocol), {
    error: `must use ${protocols.join(' or ')}`,
  });

/** Comma-separated list of exact origins, e.g. `https://celis.so,https://admin.celis.so`. */
const originList = z
  .string()
  .default('')
  .transform((value, ctx) => {
    const origins = value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    for (const origin of origins) {
      let parsed: URL;
      try {
        parsed = new URL(origin);
      } catch {
        ctx.addIssue({ code: 'custom', message: `"${origin}" is not a valid origin` });
        continue;
      }
      if (parsed.origin !== origin) {
        ctx.addIssue({
          code: 'custom',
          message: `"${origin}" must be a bare origin like ${parsed.origin} (no path or trailing slash)`,
        });
      }
    }
    return origins;
  });

const isAddressRange = (value: string) => {
  const [address = '', bits, ...rest] = value.split('/');
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return false;
  return (
    bits === undefined || (/^\d{1,3}$/.test(bits) && Number(bits) <= (version === 4 ? 32 : 128))
  );
};

/**
 * `false`, or the addresses of the proxies in front of the API
 * (`10.0.0.0/8,2400:cb00::/32`). Never "believe everybody" or a number of hops:
 * clients can write X-Forwarded-For themselves, and the limits per IP address
 * would be worth nothing.
 */
const trustedProxies = z
  .string()
  .default('false')
  .transform((value, ctx): false | string[] => {
    if (value === 'false' || value === '0') return false;
    const ranges = value.split(',').map((part) => part.trim());
    if (ranges.every(isAddressRange)) return ranges;
    ctx.addIssue({
      code: 'custom',
      message: 'must be false or the IP addresses of the proxies, e.g. 10.0.0.0/8,192.0.2.1',
    });
    return z.NEVER;
  });

/**
 * Every environment variable the API reads. Validated once at boot: the
 * process refuses to start with a readable list of every problem.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** How far to believe X-Forwarded-For: see trustedProxies. */
  TRUST_PROXY: trustedProxies,
  CORS_ORIGINS: originList,

  DATABASE_URL: url(['postgresql:', 'postgres:']),
  REDIS_URL: url(['redis:', 'rediss:']),

  MEILI_HOST: url(['http:', 'https:']),
  MEILI_MASTER_KEY: z.string().min(16, 'must be at least 16 characters'),
  /** Name of the listings index. Change it only to share one Meilisearch between environments. */
  MEILI_LISTINGS_INDEX: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,100}$/, 'must be 1–100 of A-Z a-z 0-9 _ -')
    .default('listings'),

  /** Bearer token for GET /metrics. Unset = the endpoint is off. */
  METRICS_TOKEN: z.string().min(24, 'must be at least 24 characters').optional(),

  S3_ENDPOINT: url(['http:', 'https:']),
  /** "auto" for Cloudflare R2; any region name for MinIO. */
  S3_REGION: z.string().min(1).default('auto'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET_ORIGINALS: z.string().min(3),
  S3_BUCKET_PUBLIC: z.string().min(3),
  /** Path-style URLs (http://host/bucket/key). Required by MinIO; supported by R2. */
  S3_FORCE_PATH_STYLE: booleanString.default(true),
  /** Storage address that phones and browsers can reach, for upload URLs. Default: S3_ENDPOINT. */
  S3_PRESIGN_ENDPOINT: url(['http:', 'https:']).optional(),

  // --- Media pipeline (Prompt 7) ---
  /** CDN address of the public bucket. Default (not in production): the bucket itself. */
  MEDIA_PUBLIC_BASE_URL: url(['http:', 'https:']).optional(),
  /** Images one worker process handles at the same time. */
  MEDIA_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  /** `noop` checks nothing; `http` sends each image to IMAGE_SAFETY_URL. */
  IMAGE_SAFETY_PROVIDER: z.enum(['noop', 'http']).default('noop'),
  IMAGE_SAFETY_URL: url(['http:', 'https:']).optional(),
  IMAGE_SAFETY_API_KEY: z.string().min(1).optional(),
  /** Images scoring this or higher (0–1) are rejected and get a moderation case. */
  IMAGE_SAFETY_THRESHOLD: z.coerce.number().min(0.01).max(1).default(0.8),
  IMAGE_SAFETY_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(10_000),

  // --- Auth (Prompt 4) ---
  /** PKCS#8 PEM (base64 or with \n escapes), Ed25519 or P-256. `pnpm --filter @celis/api auth:keygen`. */
  JWT_PRIVATE_KEY: z.string().min(1),
  /** Key ID written to the JWT `kid` header; change it whenever the key changes. */
  JWT_KEY_ID: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/, 'must be 1–64 of A-Z a-z 0-9 . _ -'),
  JWT_ISSUER: z.string().min(1).default('celis-api'),
  JWT_AUDIENCE: z.string().min(1).default('celis-app'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** HMAC key for OTP code hashes. At least 32 characters. */
  OTP_HMAC_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** Encrypts the staff's authenticator secrets: 32 bytes, base64. Required in production. */
  TOTP_ENCRYPTION_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes in base64')
    .optional(),
  /** Allow OTP to non-Somali numbers (diaspora). Off by default to block SMS pumping (§2.5). */
  ALLOW_INTL_OTP: booleanString.default(false),

  // --- SMS providers (adapters without complete credentials are disabled) ---
  /** Dev/test only: "send" SMS to an in-memory outbox and stderr. Refused in production. */
  SMS_CONSOLE_ENABLED: booleanString.optional(),
  /** Per-provider timeout before falling back to the next provider. */
  SMS_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(3000),
  HORMUUD_SMS_URL: url(['https:', 'http:']).optional(),
  HORMUUD_SMS_USERNAME: z.string().min(1).optional(),
  HORMUUD_SMS_PASSWORD: z.string().min(1).optional(),
  HORMUUD_SMS_SENDER_ID: z.string().min(1).max(11).optional(),
  TELESOM_SMS_URL: url(['https:', 'http:']).optional(),
  TELESOM_SMS_USERNAME: z.string().min(1).optional(),
  TELESOM_SMS_PASSWORD: z.string().min(1).optional(),
  TELESOM_SMS_SENDER_ID: z.string().min(1).max(11).optional(),
  /** Request/response shape of the aggregator: Infobip-style JSON or Twilio-style form. */
  SMS_AGGREGATOR_FLAVOR: z.enum(['infobip', 'twilio']).default('infobip'),
  SMS_AGGREGATOR_URL: url(['https:', 'http:']).optional(),
  /** Twilio: account SID. Infobip: unused. */
  SMS_AGGREGATOR_USERNAME: z.string().min(1).optional(),
  /** Infobip: API key. Twilio: auth token. */
  SMS_AGGREGATOR_API_KEY: z.string().min(1).optional(),
  SMS_AGGREGATOR_SENDER: z.string().min(1).max(16).optional(),
  /** Shared secret providers send in X-Webhook-Secret with delivery reports. Unset = webhook disabled. */
  SMS_WEBHOOK_SECRET: z.string().min(24, 'must be at least 24 characters').optional(),

  // --- Email (Prompt 5) ---
  /** Dev/test only: keep emails in memory and print them to stderr. Refused in production. */
  EMAIL_CONSOLE_ENABLED: booleanString.optional(),
  EMAIL_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Sender on a domain verified with Resend, e.g. `Celis <login@celis.so>`. */
  EMAIL_FROM: z.string().min(3).max(320).includes('@').optional(),
  // --- Push ---
  /** Google service account with the "Firebase Cloud Messaging API" role: its JSON key, base64. */
  FCM_SERVICE_ACCOUNT: z.string().min(1).optional(),
  PUSH_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  /** Address of the website, for links to listings. */
  WEB_BASE_URL: url(['https:', 'http:']).default('http://localhost:3001'),
  /** Page that opens magic links. The token is added in the URL fragment. */
  MAGIC_LINK_URL: url(['https:', 'http:']).default('http://localhost:3001/auth/email'),
  /** The same for staff who sign in to the admin app. */
  ADMIN_MAGIC_LINK_URL: url(['https:', 'http:']).default('http://localhost:3002/login/email'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Typed application configuration derived from the environment. */
export interface AppConfig {
  env: Env['NODE_ENV'];
  isProduction: boolean;
  host: string;
  port: number;
  logLevel: Env['LOG_LEVEL'];
  /** false, or the addresses of the proxies in front of the API. */
  trustProxy: false | string[];
  corsOrigins: string[];
  /** Serve Swagger UI at /docs. Never in production. */
  docsEnabled: boolean;
  /** Maximum JSON request body in bytes (100 KB). */
  bodyLimitBytes: number;
  databaseUrl: string;
  redisUrl: string;
  auth: AuthConfig;
  sms: SmsConfig;
  email: EmailConfig;
  push: PushConfig;
  meili: { host: string; apiKey: string; listingsIndex: string };
  /** undefined: GET /metrics is off. */
  metricsToken: string | undefined;
  /** Without a slash at the end. */
  webBaseUrl: string;
  s3: {
    endpoint: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    forcePathStyle: boolean;
    buckets: { originals: string; public: string };
    /** Host used in presigned upload URLs. */
    presignEndpoint: string;
  };
  media: MediaConfig;
}

export interface MediaConfig {
  /** Prefix of every variant URL, without a trailing slash. */
  publicBaseUrl: string;
  workerConcurrency: number;
  safety: {
    /** null: images are not checked. */
    http: { url: string; apiKey: string; timeoutMs: number } | null;
    threshold: number;
  };
}

export interface AuthConfig {
  jwt: SigningKey & {
    keyId: string;
    issuer: string;
    audience: string;
    accessTokenTtlSec: number;
  };
  refreshTokenTtlDays: number;
  otpHmacSecret: string;
  /** AES-256 key for authenticator secrets. null: staff cannot use the admin API. */
  totpKey: Buffer | null;
  allowInternationalOtp: boolean;
}

export interface SmsProviderCredentials {
  url: string;
  username: string;
  password: string;
  senderId: string;
}

export interface SmsConfig {
  consoleEnabled: boolean;
  timeoutMs: number;
  /** null when the credentials are missing or incomplete (adapter disabled). */
  hormuud: SmsProviderCredentials | null;
  telesom: SmsProviderCredentials | null;
  aggregator: {
    flavor: 'infobip' | 'twilio';
    url: string;
    username: string | undefined;
    apiKey: string;
    sender: string;
  } | null;
  webhookSecret: string | undefined;
  /** Providers whose credentials are only partly set: reported at boot. */
  incomplete: string[];
}

export interface EmailConfig {
  consoleEnabled: boolean;
  timeoutMs: number;
  /** null when RESEND_API_KEY or EMAIL_FROM is missing. */
  resend: { apiKey: string; from: string } | null;
  /** Page that opens sign-in links, by app. */
  magicLinkUrls: Record<MagicLinkApp, string>;
}

export interface PushConfig {
  /** null: push is off. Everything else works, and reminders go by SMS. */
  fcm: ServiceAccount | null;
  timeoutMs: number;
}

export const JSON_BODY_LIMIT_BYTES = 100 * 1024;

type ParsedEnv = z.infer<typeof EnvSchema>;

function providerCredentials(
  name: string,
  values: { url?: string; username?: string; password?: string; senderId?: string },
  incomplete: string[],
): SmsProviderCredentials | null {
  const { url: endpoint, username, password, senderId } = values;
  if (endpoint && username && password && senderId) {
    return { url: endpoint, username, password, senderId };
  }
  if (endpoint ?? username ?? password ?? senderId) incomplete.push(name);
  return null;
}

function buildSmsConfig(env: ParsedEnv, isProduction: boolean): SmsConfig {
  const incomplete: string[] = [];
  const hormuud = providerCredentials(
    'hormuud',
    {
      url: env.HORMUUD_SMS_URL,
      username: env.HORMUUD_SMS_USERNAME,
      password: env.HORMUUD_SMS_PASSWORD,
      senderId: env.HORMUUD_SMS_SENDER_ID,
    },
    incomplete,
  );
  const telesom = providerCredentials(
    'telesom',
    {
      url: env.TELESOM_SMS_URL,
      username: env.TELESOM_SMS_USERNAME,
      password: env.TELESOM_SMS_PASSWORD,
      senderId: env.TELESOM_SMS_SENDER_ID,
    },
    incomplete,
  );
  const needsUsername = env.SMS_AGGREGATOR_FLAVOR === 'twilio';
  let aggregator: SmsConfig['aggregator'] = null;
  if (
    env.SMS_AGGREGATOR_URL &&
    env.SMS_AGGREGATOR_API_KEY &&
    env.SMS_AGGREGATOR_SENDER &&
    (!needsUsername || env.SMS_AGGREGATOR_USERNAME)
  ) {
    aggregator = {
      flavor: env.SMS_AGGREGATOR_FLAVOR,
      url: env.SMS_AGGREGATOR_URL,
      username: env.SMS_AGGREGATOR_USERNAME,
      apiKey: env.SMS_AGGREGATOR_API_KEY,
      sender: env.SMS_AGGREGATOR_SENDER,
    };
  } else if (
    env.SMS_AGGREGATOR_URL ??
    env.SMS_AGGREGATOR_API_KEY ??
    env.SMS_AGGREGATOR_SENDER ??
    env.SMS_AGGREGATOR_USERNAME
  ) {
    incomplete.push('aggregator');
  }
  return {
    consoleEnabled: env.SMS_CONSOLE_ENABLED ?? !isProduction,
    timeoutMs: env.SMS_TIMEOUT_MS,
    hormuud,
    telesom,
    aggregator,
    webhookSecret: env.SMS_WEBHOOK_SECRET,
    incomplete,
  };
}

export class EnvValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(
      `Invalid environment configuration (${String(problems.length)} problem${problems.length === 1 ? '' : 's'}):\n` +
        problems.map((problem) => `  - ${problem}`).join('\n'),
    );
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates `source` (usually `process.env`) and returns the typed config.
 * Throws {@link EnvValidationError} listing every problem. Values are never
 * echoed back, so secrets cannot leak into logs.
 */
export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
  // Treat empty strings as unset so `KEY=` in .env falls back to the default.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = EnvSchema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => {
        const key = issue.path.join('.') || '(root)';
        const message =
          issue.code === 'invalid_type' && issue.input === undefined
            ? 'is required'
            : issue.message;
        return `${key}: ${message}`;
      }),
    );
  }
  const env = result.data;
  const isProduction = env.NODE_ENV === 'production';
  const problems: string[] = [];

  let signingKey: SigningKey | undefined;
  try {
    signingKey = parseSigningKey(env.JWT_PRIVATE_KEY);
  } catch (error) {
    problems.push(`JWT_PRIVATE_KEY: ${(error as Error).message}`);
  }

  let fcm: ServiceAccount | null = null;
  try {
    if (env.FCM_SERVICE_ACCOUNT) fcm = parseServiceAccount(env.FCM_SERVICE_ACCOUNT);
  } catch (error) {
    problems.push(`FCM_SERVICE_ACCOUNT: ${(error as Error).message}`);
  }

  const sms = buildSmsConfig(env, isProduction);
  const email: EmailConfig = {
    consoleEnabled: env.EMAIL_CONSOLE_ENABLED ?? !isProduction,
    timeoutMs: env.EMAIL_TIMEOUT_MS,
    resend:
      env.RESEND_API_KEY && env.EMAIL_FROM
        ? { apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM }
        : null,
    magicLinkUrls: { web: env.MAGIC_LINK_URL, admin: env.ADMIN_MAGIC_LINK_URL },
  };
  const safetyHttp =
    env.IMAGE_SAFETY_PROVIDER === 'http' && env.IMAGE_SAFETY_URL && env.IMAGE_SAFETY_API_KEY
      ? {
          url: env.IMAGE_SAFETY_URL,
          apiKey: env.IMAGE_SAFETY_API_KEY,
          timeoutMs: env.IMAGE_SAFETY_TIMEOUT_MS,
        }
      : null;
  if (env.IMAGE_SAFETY_PROVIDER === 'http' && !safetyHttp) {
    problems.push('IMAGE_SAFETY_PROVIDER: "http" needs IMAGE_SAFETY_URL and IMAGE_SAFETY_API_KEY');
  }
  if (isProduction) {
    if (!env.TOTP_ENCRYPTION_KEY) {
      problems.push('TOTP_ENCRYPTION_KEY: is required in production');
    }
    if (!env.WEB_BASE_URL.startsWith('https://')) {
      problems.push('WEB_BASE_URL: must be an https URL in production');
    }
    if (!env.MEDIA_PUBLIC_BASE_URL?.startsWith('https://')) {
      problems.push('MEDIA_PUBLIC_BASE_URL: must be an https URL in production');
    }
    if (env.CORS_ORIGINS.length === 0) {
      problems.push('CORS_ORIGINS: must list at least one origin in production');
    }
    if (sms.consoleEnabled) {
      problems.push('SMS_CONSOLE_ENABLED: the console SMS provider is not allowed in production');
    }
    if (!sms.hormuud && !sms.telesom && !sms.aggregator) {
      problems.push(
        'SMS providers: configure at least one of HORMUUD_SMS_*, TELESOM_SMS_* or SMS_AGGREGATOR_* in production',
      );
    }
    if (email.consoleEnabled) {
      problems.push(
        'EMAIL_CONSOLE_ENABLED: the console email provider is not allowed in production',
      );
    }
    if (!email.resend) {
      problems.push('Email provider: set RESEND_API_KEY and EMAIL_FROM in production');
    }
    if (!email.magicLinkUrls.web.startsWith('https://')) {
      problems.push('MAGIC_LINK_URL: must be an https URL in production');
    }
    if (!email.magicLinkUrls.admin.startsWith('https://')) {
      problems.push('ADMIN_MAGIC_LINK_URL: must be an https URL in production');
    }
  }
  if (problems.length > 0 || !signingKey) throw new EnvValidationError(problems);

  return {
    env: env.NODE_ENV,
    isProduction,
    host: env.HOST,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    trustProxy: env.TRUST_PROXY,
    corsOrigins: env.CORS_ORIGINS,
    docsEnabled: !isProduction,
    bodyLimitBytes: JSON_BODY_LIMIT_BYTES,
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    meili: {
      host: env.MEILI_HOST,
      apiKey: env.MEILI_MASTER_KEY,
      listingsIndex: env.MEILI_LISTINGS_INDEX,
    },
    metricsToken: env.METRICS_TOKEN,
    webBaseUrl: env.WEB_BASE_URL.replace(/\/+$/, ''),
    s3: {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY,
      secretAccessKey: env.S3_SECRET_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      buckets: { originals: env.S3_BUCKET_ORIGINALS, public: env.S3_BUCKET_PUBLIC },
      presignEndpoint: env.S3_PRESIGN_ENDPOINT ?? env.S3_ENDPOINT,
    },
    media: {
      publicBaseUrl: (
        env.MEDIA_PUBLIC_BASE_URL ??
        `${env.S3_ENDPOINT.replace(/\/+$/, '')}/${env.S3_BUCKET_PUBLIC}`
      ).replace(/\/+$/, ''),
      workerConcurrency: env.MEDIA_WORKER_CONCURRENCY,
      safety: { http: safetyHttp, threshold: env.IMAGE_SAFETY_THRESHOLD },
    },
    auth: {
      jwt: {
        ...signingKey,
        keyId: env.JWT_KEY_ID,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        accessTokenTtlSec: env.ACCESS_TOKEN_TTL_SEC,
      },
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      otpHmacSecret: env.OTP_HMAC_SECRET,
      totpKey: env.TOTP_ENCRYPTION_KEY ? Buffer.from(env.TOTP_ENCRYPTION_KEY, 'base64') : null,
      allowInternationalOtp: env.ALLOW_INTL_OTP,
    },
    sms,
    email,
    push: { fcm, timeoutMs: env.PUSH_TIMEOUT_MS },
  };
}
