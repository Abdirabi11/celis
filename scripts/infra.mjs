#!/usr/bin/env node
// Wrapper around `docker compose` for infra/docker-compose.yml.
// Validates the root .env before starting anything (HARD RULE 3).
// Usage: node scripts/infra.mjs <up|down|logs|ps|reset> [--yes]
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
const composeFile = join(root, 'infra', 'docker-compose.yml');

/** Required variables and the rule each must satisfy. */
const RULES = {
  POSTGRES_PASSWORD: { min: 8 },
  MEILI_MASTER_KEY: { min: 16 },
  S3_ACCESS_KEY: { min: 3 },
  S3_SECRET_KEY: { min: 8 },
  S3_BUCKET_ORIGINALS: { min: 3 },
  S3_BUCKET_PUBLIC: { min: 3 },
};

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function loadAndValidateEnv() {
  if (!existsSync(envFile)) {
    fail(
      'No .env at the repo root. Run `cp .env.example .env` and replace every "replace-me" value.',
    );
  }
  process.loadEnvFile(envFile);
  linkInfraEnv();
  const problems = [];
  for (const [name, { min }] of Object.entries(RULES)) {
    const value = process.env[name] ?? '';
    if (value === '') problems.push(`${name} is missing`);
    else if (value.startsWith('replace-me'))
      problems.push(`${name} still has the placeholder value`);
    else if (value.length < min) problems.push(`${name} must be at least ${min} characters`);
  }
  if (problems.length > 0) {
    fail(
      `Invalid .env:\n  - ${problems.join('\n  - ')}\nGenerate secrets with: openssl rand -hex 24`,
    );
  }
}

/**
 * Compose reads `.env` from the compose file's folder (infra/). Link it to the root
 * .env so a plain `docker compose -f infra/docker-compose.yml ps` sees the same
 * values. The link is git-ignored by the `.env*` rule.
 */
function linkInfraEnv() {
  const link = join(root, 'infra', '.env');
  let present = false;
  try {
    lstatSync(link);
    present = true;
  } catch {
    present = false;
  }
  if (!present) symlinkSync('../.env', link);
}

function compose(args) {
  const result = spawnSync(
    'docker',
    ['compose', '-f', composeFile, '--env-file', envFile, ...args],
    { stdio: 'inherit', cwd: root },
  );
  if (result.error)
    fail(`Could not run docker: ${result.error.message}. Is Docker Desktop running?`);
  process.exit(result.status ?? 1);
}

async function confirmReset() {
  console.warn(
    '\n⚠️  WARNING: infra:reset stops every Celis container and DELETES ALL LOCAL DATA:\n' +
      '   Postgres database, Redis data, Meilisearch indexes and every MinIO object.\n' +
      '   This cannot be undone.\n',
  );
  if (process.argv.includes('--yes')) return;
  if (!process.stdin.isTTY)
    fail('Not an interactive terminal. Re-run with `pnpm infra:reset --yes` to confirm.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Type "reset" to continue: ');
  rl.close();
  if (answer.trim() !== 'reset') fail('Aborted. Nothing was deleted.');
}

const command = process.argv[2];
switch (command) {
  case 'up':
    loadAndValidateEnv();
    compose(['up', '-d', '--wait']);
    break;
  case 'down':
    loadAndValidateEnv();
    compose(['down']);
    break;
  case 'logs':
    loadAndValidateEnv();
    compose(['logs', '-f', '--tail', '200']);
    break;
  case 'ps':
    loadAndValidateEnv();
    compose(['ps', '-a']);
    break;
  case 'reset':
    loadAndValidateEnv();
    await confirmReset();
    compose(['down', '--volumes', '--remove-orphans']);
    break;
  default:
    fail('Usage: node scripts/infra.mjs <up|down|logs|ps|reset> [--yes]');
}
