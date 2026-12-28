import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig } from 'prisma/config';

// Load apps/api/.env when present (git-ignored). CI and production set real env vars instead.
const envFile = join(import.meta.dirname, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // The seed is compiled by `tsc` first (see the db:seed script), so no TS runtime
    // such as tsx/esbuild, and no extra install scripts, is needed.
    seed: 'node dist/db/seed/cli.js',
  },
  datasource: {
    // Optional so `prisma generate` works without a database (CI, fresh clones).
    url: process.env.DATABASE_URL,
  },
});
