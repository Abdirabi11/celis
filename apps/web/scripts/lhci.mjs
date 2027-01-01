// Lighthouse CI for home, search and a listing: fails when lighthouserc.json is not met. Needs Docker and
// a browser, like the e2e tests. The reports stay in .lighthouseci.
//   pnpm --filter @celis/web lhci [--url=http://localhost:3195]
/* eslint-disable no-console -- the scores are the result */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { chromium } from '@playwright/test';

import { findListingPath, startWebsite } from './website.mjs';

const { values: options } = parseArgs({ options: { url: { type: 'string' } } });
const root = join(import.meta.dirname, '..');
const reports = join(root, '.lighthouseci');

async function lhci(...args) {
  const child = spawn('node_modules/.bin/lhci', [...args, '--config=lighthouserc.json'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      // With PLAYWRIGHT_CHANNEL=chrome Lighthouse looks for the installed Chrome itself.
      ...(process.env.PLAYWRIGHT_CHANNEL || process.env.CHROME_PATH
        ? {}
        : { CHROME_PATH: chromium.executablePath() }),
    },
  });
  const [code] = await once(child, 'exit');
  return code === 0;
}

let site;
try {
  site = options.url ? undefined : await startWebsite();
  const origin = site?.origin ?? new URL(options.url).origin;
  const urls = ['/so', '/so/search?q=samsung', await findListingPath(origin)].map(
    (path) => origin + path,
  );
  // Visitors rarely are the first.
  for (const url of urls) await (await fetch(url)).text();
  rmSync(reports, { recursive: true, force: true });
  if (!(await lhci('collect', ...urls.map((url) => `--url=${url}`)))) {
    throw new Error('Lighthouse could not measure');
  }
  console.table(
    readdirSync(reports)
      .filter((file) => /^lhr-.*\.json$/.test(file))
      .map((file) => JSON.parse(readFileSync(join(reports, file), 'utf8')))
      .map(({ requestedUrl, categories, audits, environment }) => ({
        page: new URL(requestedUrl).pathname.slice(0, 24),
        ...Object.fromEntries(
          Object.values(categories).map(({ id, score }) => [id, Math.round(score * 100)]),
        ),
        LCP: audits['largest-contentful-paint'].displayValue,
        TBT: audits['total-blocking-time'].displayValue,
        CLS: audits['cumulative-layout-shift'].displayValue,
        // How fast this computer was during the run: low numbers mean low scores.
        computer: Math.round(environment.benchmarkIndex),
      })),
  );
  if (!(await lhci('assert'))) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await site?.stop();
}
