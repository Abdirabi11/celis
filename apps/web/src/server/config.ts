import { z } from 'zod';

const httpUrl = z.url({ protocol: /^https?$/ });

/** "a, b" → ["a", "b"]; missing or empty → []. */
const list = (item: z.ZodString) =>
  z
    .string()
    .default('')
    .transform((text) =>
      text
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item));

const EnvSchema = z.object({
  API_URL: httpUrl,
  SITE_URL: httpUrl,
  MEDIA_ORIGIN: httpUrl,
  UPLOAD_ORIGIN: httpUrl,
  ANDROID_APPS: list(
    z.string().regex(/^[\w.]+=([0-9A-F]{2}:){31}[0-9A-F]{2}$/, 'must be package=SHA-256 pairs'),
  ),
  IOS_APPS: list(z.string().regex(/^[A-Z0-9]{10}\.[\w.-]+$/, 'must be TEAMID.bundle.id')),
  SESSION_SECRET: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes in base64'),
});

export interface Config {
  apiUrl: string;
  /** Address of this website, without a slash at the end. */
  siteUrl: string;
  /** Scheme and host that photos come from. */
  mediaOrigin: string;
  /** Scheme and host that browsers send photos to. */
  uploadOrigin: string;
  sessionKey: Uint8Array;
  /** Apps that may open our links: package name and fingerprint of the signing certificate. */
  androidApps: { packageName: string; fingerprint: string }[];
  /** The same for iOS, as `TEAMID.bundle.id`. */
  iosApps: string[];
}

/** Throws one error that lists every problem, without the values. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      ({ path, message }) => `  - ${path.join('.')}: ${message}`,
    );
    throw new Error(`Invalid environment of the web app:\n${problems.join('\n')}`);
  }
  return {
    apiUrl: result.data.API_URL,
    siteUrl: new URL(result.data.SITE_URL).origin,
    mediaOrigin: new URL(result.data.MEDIA_ORIGIN).origin,
    uploadOrigin: new URL(result.data.UPLOAD_ORIGIN).origin,
    sessionKey: new Uint8Array(Buffer.from(result.data.SESSION_SECRET, 'base64')),
    androidApps: result.data.ANDROID_APPS.map((app) => {
      const [packageName = '', fingerprint = ''] = app.split('=');
      return { packageName, fingerprint };
    }),
    iosApps: result.data.IOS_APPS,
  };
}

let config: Config | undefined;
/** Not read while building: one build runs in every environment. */
export const getConfig = (): Config => (config ??= parseConfig(process.env));
