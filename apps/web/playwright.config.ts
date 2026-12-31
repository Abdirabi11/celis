import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defineConfig, devices } from '@playwright/test';

// Not the ports of the admin app: both suites may run at once.
const API_PORT = 3192;
const WEB_PORT = 3193;
const STORAGE_PORT = 3197;
// Test processes read this file again: the name must stay the same.
process.env.E2E_MESSAGES ??= join(tmpdir(), `celis-web-e2e-${randomBytes(6).toString('hex')}.log`);

/** Needs Docker and a browser (`pnpm --filter @celis/web exec playwright install chromium`). */
export default defineConfig({
  testDir: 'e2e',
  // One API for all tests.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  timeout: 90_000,
  // One picture for all systems: the fonts are our own, only the smoothing differs a little.
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  // Generous: computers that run these tests are often busy.
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.03, animations: 'disabled' },
  },
  use: {
    // What most people have.
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${String(WEB_PORT)}`,
    // e.g. `chrome`: the installed browser in place of the downloaded one.
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `node ../api/scripts/staff-env.mjs --port=${String(API_PORT)} --messages=${process.env.E2E_MESSAGES} --listings=120 --storage=${String(STORAGE_PORT)}`,
      url: `http://127.0.0.1:${String(API_PORT)}/health/live`,
      // The first run downloads the images.
      timeout: 300_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 30_000 },
    },
    {
      // Answers kept from an earlier run have the ids of a database that is gone.
      command: `pnpm exec next build && rm -rf .next/cache/fetch-cache && pnpm exec next start --port ${String(WEB_PORT)}`,
      url: `http://localhost:${String(WEB_PORT)}/so`,
      timeout: 180_000,
      // Takes precedence over .env.local.
      env: {
        API_URL: `http://127.0.0.1:${String(API_PORT)}`,
        SITE_URL: `http://localhost:${String(WEB_PORT)}`,
        // Nobody answers there: see e2e/fixtures.ts.
        MEDIA_ORIGIN: 'http://media.test',
        UPLOAD_ORIGIN: `http://localhost:${String(STORAGE_PORT)}`,
        SESSION_SECRET: randomBytes(32).toString('base64'),
      },
    },
  ],
});
