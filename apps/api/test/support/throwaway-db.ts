import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import pg from 'pg';

export const API_ROOT = join(import.meta.dirname, '..', '..');
const PRISMA_BIN = join(API_ROOT, 'node_modules', '.bin', 'prisma');

/** DATABASE_URL from apps/api/.env or the environment (CI). */
export function serverDatabaseUrl(): string {
  const envFile = join(API_ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === '') {
    throw new Error('DATABASE_URL is not set. Run `pnpm infra:up` and create apps/api/.env.');
  }
  return url;
}

export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

export async function adminQuery(serverUrl: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: serverUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

export interface ThrowawayDatabase {
  name: string;
  url: string;
  drop: () => Promise<void>;
}

/**
 * Creates an empty database on the DATABASE_URL server (its user needs
 * CREATE DATABASE), optionally applies every migration, and returns a way to
 * drop it. Keeps e2e tests off the developer's own data.
 */
export async function createThrowawayDatabase(
  options: { migrate?: boolean; prefix?: string } = {},
): Promise<ThrowawayDatabase> {
  const serverUrl = serverDatabaseUrl();
  const name = `${options.prefix ?? 'celis_test'}_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  const url = withDatabase(serverUrl, name);
  await adminQuery(serverUrl, `CREATE DATABASE "${name}"`);
  if (options.migrate ?? true) {
    execFileSync(PRISMA_BIN, ['migrate', 'deploy'], {
      cwd: API_ROOT,
      env: { ...process.env, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      stdio: 'pipe',
    });
  }
  return {
    name,
    url,
    drop: () => adminQuery(serverUrl, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
  };
}
