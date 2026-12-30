import { z } from 'zod';

const EnvSchema = z.object({
  API_URL: z.url({ protocol: /^https?$/ }),
  SESSION_SECRET: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes in base64'),
});

export interface Config {
  apiUrl: string;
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
    sessionKey: new Uint8Array(Buffer.from(result.data.SESSION_SECRET, 'base64')),
  };
}

let config: Config | undefined;
/** Not read while building: one build runs in every environment. */
export const getConfig = (): Config => (config ??= parseConfig(process.env));
