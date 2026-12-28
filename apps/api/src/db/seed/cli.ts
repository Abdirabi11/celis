// Entry point for `prisma db seed` (compiled to dist/db/seed/cli.js first).
import { join } from 'node:path';

import { createPrismaClient } from '../client.js';

import { loadSeedData } from './data.js';
import { parseSeedEnv } from './env.js';
import { runSeed } from './run.js';

// dist/db/seed → package root is three levels up.
const SEED_DATA_DIR = join(import.meta.dirname, '..', '..', '..', 'prisma', 'seed-data');

async function main(): Promise<void> {
  const env = parseSeedEnv(process.env);
  const data = loadSeedData(SEED_DATA_DIR);
  const prisma = createPrismaClient(env.databaseUrl);
  try {
    const summary = await runSeed(prisma, data, env.admin);
    process.stdout.write(
      `Seed complete (admin: ${summary.admin}).\n${JSON.stringify(summary.counts, null, 2)}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
