import { z } from 'zod';

const httpUrl = z.url({ protocol: /^https?$/ });

const EnvSchema = z.object({
  API_URL: httpUrl,
  SITE_URL: httpUrl,
  MEDIA_ORIGIN: httpUrl,
  UPLOAD_ORIGIN: httpUrl,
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
  };
}

let config: Config | undefined;
/** Not read while building: one build runs in every environment. */
export const getConfig = (): Config => (config ??= parseConfig(process.env));
