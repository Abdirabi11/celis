import { z } from 'zod';

import { parsePhone } from '@celis/contracts';

/**
 * Normalises a Somali mobile number to E.164 (+252…) with the same rules as
 * OTP sign-in (@celis/contracts parsePhone), so the seeded admin can log in.
 * Throws for anything that is not a Somali mobile number.
 */
export function normalizeSomaliPhone(input: string): string {
  const parsed = parsePhone(input);
  if (!parsed.ok) {
    throw new Error(
      'SEED_ADMIN_PHONE must be a Somali number: a mobile in E.164 form, e.g. +2526XXXXXXXX',
    );
  }
  return parsed.e164;
}

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const seedEnvSchema = z.object({
  DATABASE_URL: z
    .string({ error: 'DATABASE_URL is required' })
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a postgresql:// URL'),
  SEED_ADMIN_PHONE: optionalString.transform((v, ctx) => {
    if (v === undefined) return undefined;
    try {
      return normalizeSomaliPhone(v);
    } catch (error) {
      ctx.addIssue({ code: 'custom', message: (error as Error).message });
      return z.NEVER;
    }
  }),
  SEED_ADMIN_EMAIL: optionalString
    .pipe(z.email('SEED_ADMIN_EMAIL must be an email').optional())
    .transform((v) => v?.toLowerCase()),
});

export interface AdminSeedInput {
  phone?: string | undefined;
  email?: string | undefined;
}

export interface SeedEnv {
  databaseUrl: string;
  admin: AdminSeedInput;
}

/** Validates the seed's environment. Throws one readable error listing every problem. */
export function parseSeedEnv(env: NodeJS.ProcessEnv): SeedEnv {
  const result = seedEnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.message}`).join('\n');
    throw new Error(`Invalid seed environment:\n${problems}`);
  }
  return {
    databaseUrl: result.data.DATABASE_URL,
    admin: { phone: result.data.SEED_ADMIN_PHONE, email: result.data.SEED_ADMIN_EMAIL },
  };
}
