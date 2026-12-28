#!/usr/bin/env node
// Guarded wrapper around `prisma migrate reset`: drops the database in DATABASE_URL,
// re-applies every migration and re-runs the seed.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

if (existsSync('.env')) process.loadEnvFile('.env');

let target = '(DATABASE_URL is not set)';
try {
  const url = new URL(process.env.DATABASE_URL ?? '');
  target = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
} catch {
  // keep the placeholder text
}

console.warn(
  `\n⚠️  WARNING: db:reset DROPS EVERY TABLE AND ROW in ${target},\n` +
    '   then re-applies all migrations and re-runs the seed. This cannot be undone.\n' +
    '   Never point DATABASE_URL at staging or production when running this.\n',
);

if (!process.argv.includes('--yes')) {
  if (!process.stdin.isTTY) {
    console.error('Not an interactive terminal. Re-run with `pnpm db:reset --yes` to confirm.');
    process.exit(1);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Type "reset" to continue: ');
  rl.close();
  if (answer.trim() !== 'reset') {
    console.error('Aborted. Nothing was changed.');
    process.exit(1);
  }
}

const build = spawnSync('pnpm', ['exec', 'tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
const reset = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'reset', '--force'], {
  stdio: 'inherit',
});
if (reset.status !== 0) process.exit(reset.status ?? 1);
const seed = spawnSync('pnpm', ['exec', 'prisma', 'db', 'seed'], { stdio: 'inherit' });
process.exit(seed.status ?? 1);
