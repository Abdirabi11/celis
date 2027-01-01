// LCP, TTI and bytes of the most important pages on a slow phone: the numbers in docs/perf/web.md.
// Chrome DevTools' "Slow 3G" and "Fast 3G" with a CPU four times slower, a cold cache, and Lighthouse's
// Moto G screen. The slow network is real (not estimated), so each page takes up to a minute.
//   pnpm --filter @celis/web perf:measure [--url=http://localhost:3195 --cookie=…] [--runs=1]
/* eslint-disable no-console -- the numbers are the result */
import { parseArgs } from 'node:util';

import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';

import { findListingPath, startWebsite } from './website.mjs';

const { values: options } = parseArgs({
  options: {
    url: { type: 'string' },
    cookie: { type: 'string' },
    runs: { type: 'string', default: '1' },
    /** Only these pages, e.g. `listing,post`. */
    pages: { type: 'string', default: 'home,search,listing,post' },
  },
});

/** The presets of Chrome DevTools, with the factors that it applies itself. */
const NETWORKS = {
  'Slow 3G': { requestLatencyMs: 2000, downloadThroughputKbps: 400, uploadThroughputKbps: 400 },
  'Fast 3G': { requestLatencyMs: 562.5, downloadThroughputKbps: 1440, uploadThroughputKbps: 675 },
};
const median = (numbers) => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const seconds = (ms) => (ms / 1000).toFixed(1);
const kb = (bytes) => (bytes / 1024).toFixed(0);

const PORT = 9333;
const TRIES = 3;

/** One visit. In a browser of its own: the service worker of the last visit confuses Lighthouse. */
async function measure(url, throttling, cookie) {
  const channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    args: [`--remote-debugging-port=${String(PORT)}`],
  });
  try {
    // In the browser itself: Chrome drops a Cookie header that is added to its requests.
    const session = await browser.newBrowserCDPSession();
    await session.send('Storage.setCookies', {
      cookies: cookie.split('; ').map((pair) => ({
        name: pair.slice(0, pair.indexOf('=')),
        value: pair.slice(pair.indexOf('=') + 1),
        url,
        path: '/',
        secure: true,
      })),
    });
    const { lhr } = await lighthouse(url, {
      port: PORT,
      logLevel: 'error',
      onlyAudits: ['largest-contentful-paint', 'interactive', 'network-requests'],
      throttlingMethod: 'devtools',
      throttling: { ...throttling, cpuSlowdownMultiplier: 4 },
      maxWaitForLoad: 60_000,
      // TTI needs five quiet seconds after the last work.
      cpuQuietThresholdMs: 5500,
      networkQuietThresholdMs: 5500,
      disableFullPageScreenshot: true,
    });
    if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
    if (new URL(lhr.finalDisplayedUrl).pathname !== new URL(url).pathname) {
      throw new Error(`${url} led to ${lhr.finalDisplayedUrl}`);
    }
    const { audits } = lhr;
    const requests = audits['network-requests'].details.items;
    const sum = (type) =>
      requests
        .filter((one) => !type || one.resourceType === type)
        .reduce((total, one) => total + (one.transferSize ?? 0), 0);
    const result = {
      lcp: audits['largest-contentful-paint'].numericValue,
      tti: audits.interactive.numericValue,
      total: sum(),
      scripts: sum('Script'),
    };
    if (!result.lcp || !result.tti) throw new Error(`${url}: the trace is incomplete`);
    return result;
  } finally {
    await browser.close();
  }
}
/** Busy computers leave no quiet seconds at times. */
async function measureAgain(...args) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await measure(...args);
    } catch (error) {
      if (attempt === TRIES) throw error;
      console.error(`Once more: ${error.message}`);
    }
  }
}

let site;
try {
  if (options.url) site = { origin: options.url, signIn: () => options.cookie };
  else site = await startWebsite();
  const { origin } = site;
  const cookie = await site.signIn();
  const pages = [
    { name: 'home', path: '/so' },
    { name: 'search', path: '/so/search?q=samsung' },
    { name: 'listing', path: await findListingPath(origin) },
    { name: 'post', path: '/so/post' },
  ].filter(({ name }) => options.pages.split(',').includes(name));
  // Visitors rarely are the first.
  for (const { path } of pages) await (await fetch(origin + path, { headers: { cookie } })).text();
  const rows = [];
  for (const [network, throttling] of Object.entries(NETWORKS)) {
    for (const page of pages) {
      const runs = [];
      for (let run = 0; run < Number(options.runs); run++) {
        runs.push(await measureAgain(origin + page.path, throttling, cookie));
      }
      const of = (key) => median(runs.map((run) => run[key]));
      rows.push({
        network,
        page: page.name,
        'LCP s': seconds(of('lcp')),
        'TTI s': seconds(of('tti')),
        'total KB': kb(of('total')),
        'scripts KB': kb(of('scripts')),
      });
    }
  }
  console.table(rows);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await site?.stop?.();
}
