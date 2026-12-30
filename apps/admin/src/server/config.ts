import { z } from 'zod';

export const APP_ENVS = ['development', 'staging', 'production'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const EnvSchema = z.object({
  API_URL: z.url({ protocol: /^https?$/ }),
  SESSION_SECRET: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes in base64'),
  // The API's setting of the same name. The browser may load pictures from there and nowhere else.
  MEDIA_PUBLIC_BASE_URL: z.url({ protocol: /^https?$/ }),
  // No default: a production server with a "DEV" badge would be dangerous.
  APP_ENV: z.enum(APP_ENVS),
});

export interface Config {
  apiUrl: string;
  sessionKey: Uint8Array;
  mediaOrigin: string;
  appEnv: AppEnv;
}

/** Throws one error that lists every problem, without the values. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      ({ path, message }) => `  - ${path.join('.')}: ${message}`,
    );
    throw new Error(`Invalid environment of the admin app:\n${problems.join('\n')}`);
  }
  const { API_URL, SESSION_SECRET, MEDIA_PUBLIC_BASE_URL, APP_ENV } = result.data;
  return {
    apiUrl: API_URL,
    sessionKey: new Uint8Array(Buffer.from(SESSION_SECRET, 'base64')),
    mediaOrigin: new URL(MEDIA_PUBLIC_BASE_URL).origin,
    appEnv: APP_ENV,
  };
}

let config: Config | undefined;
/** Not read while building: one build runs in every environment. */
export const getConfig = (): Config => (config ??= parseConfig(process.env));
