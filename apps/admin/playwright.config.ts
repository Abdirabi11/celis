import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defineConfig, devices } from '@playwright/test';

const API_PORT = 3190;
const ADMIN_PORT = 3191;
// Test processes read this file again: the name must stay the same.
process.env.E2E_MESSAGES ??= join(
  tmpdir(),
  `celis-admin-e2e-${randomBytes(6).toString('hex')}.log`,
);

/** Needs Docker and a browser (`pnpm --filter @celis/admin exec playwright install chromium`). */
export default defineConfig({
  testDir: 'e2e',
  // One API and one set of accounts for all tests.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${String(ADMIN_PORT)}`,
    // e.g. `chrome`: the installed browser in place of the downloaded one.
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `node ../api/scripts/staff-env.mjs --port=${String(API_PORT)} --messages=${process.env.E2E_MESSAGES}`,
      url: `http://127.0.0.1:${String(API_PORT)}/health/live`,
      // The first run downloads the images.
      timeout: 300_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 30_000 },
    },
    {
      command: `pnpm exec next build && pnpm exec next start --port ${String(ADMIN_PORT)}`,
      url: `http://localhost:${String(ADMIN_PORT)}/login`,
      timeout: 180_000,
      // Takes precedence over .env.local.
      env: {
        API_URL: `http://127.0.0.1:${String(API_PORT)}`,
        SESSION_SECRET: randomBytes(32).toString('base64'),
        APP_ENV: 'staging',
        // Not a server: the tests answer for it.
        MEDIA_PUBLIC_BASE_URL: 'http://media.test',
      },
    },
  ],
});
