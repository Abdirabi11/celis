#!/usr/bin/env node
// Measures what a phone on a congested 3G link downloads before anybody scrolls, and fails above
// 300 KB (blueprint §1.4). Needs Docker and a browser, like the e2e tests.
//   pnpm --filter @celis/web perf:budget
// Uses a production build and a real API in throwaway containers. Every photo weighs 25 KB, the most
// that the worker makes. With --url=http://localhost:3001 it measures a website that runs already,
// with the photos it has.
/* eslint-disable no-console -- the numbers are the result */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { chromium, devices } from '@playwright/test';

const BUDGET = 300 * 1024;
const PHOTO_BYTES = 25 * 1024;
/** The large one of a listing. */
const FULL_PHOTO_BYTES = 120 * 1024;
const PORTS = { api: 3194, web: 3195, media: 3196 };
const root = join(import.meta.dirname, '..');
const { values: options } = parseArgs({ options: { url: { type: 'string' } } });

/** Chrome's "Slow 3G" upload and latency with 750 kbit/s down: a bad evening on Hormuud 3G. */
const NETWORK = {
  offline: false,
  latency: 400,
  downloadThroughput: 93_750,
  uploadThroughput: 31_250,
};

/** The budget is for the design target of the blueprint. The other one shows more photos at once. */
const PHONES = [
  { phone: 'Android Go, 360x640', viewport: { width: 360, height: 640 }, isJudged: true },
  { phone: 'Pixel 7, 412x839', viewport: { width: 412, height: 839 }, isJudged: false },
];

const PAGES = [
  { name: 'home', path: '/so' },
  { name: 'search', path: '/so/search?q=samsung' },
  { name: 'category', path: '/so/mogadishu/mobile-phones' },
  { name: 'home, Arabic', path: '/ar' },
  { name: 'category, Arabic', path: '/ar/mogadishu/mobile-phones' },
  // `path`: found on the home page. The budget is for lists; one large photo is 120 KB of this.
  { name: 'listing', find: '/so', isList: false },
  { name: 'home, low data', path: '/so', cookies: [{ name: 'celis_low_data', value: '1' }] },
];

/** One grey pixel. Decoders ignore what follows the picture. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mOsrwcAAYkBCFwgQ6kAAAAASUVORK5CYII=',
  'base64',
);
const photoOf = (bytes) => Buffer.concat([PIXEL, randomBytes(bytes - PIXEL.length)]);
const [photo, fullPhoto] = [PHOTO_BYTES, FULL_PHOTO_BYTES].map(photoOf);

const children = [];
/** Its output is shown only when it fails. */
function start(command, args, env = {}) {
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env } });
  children.push(child);
  child.log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (text) => (child.log += text));
  return child;
}
async function finished(child, name) {
  const [code] = await once(child, 'exit');
  if (code !== 0) throw new Error(`${name} failed:\n${child.log}`);
}
async function answers(url, child, name) {
  for (;;) {
    if (child.exitCode !== null) throw new Error(`${name} stopped:\n${child.log}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not up yet.
    }
    await sleep(250);
  }
}

/** Bytes on the wire, headers included, until nothing is loading any more. */
async function measure(
  browser,
  origin,
  { phone, viewport, isJudged },
  { name, path, cookies = [], isList = true },
) {
  const context = await browser.newContext({ ...devices['Pixel 7'], viewport });
  await context.addCookies(cookies.map((cookie) => ({ ...cookie, url: origin })));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', NETWORK);
  const requests = new Map();
  cdp.on('Network.responseReceived', ({ requestId, type, response }) => {
    // Placeholders are inside the page and counted there.
    if (!response.url.startsWith('data:')) requests.set(requestId, { type });
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    const request = requests.get(requestId);
    if (request) request.bytes = encodedDataLength;
  });
  const response = await page.goto(origin + path, {
    waitUntil: 'networkidle',
    timeout: 90_000,
  });
  if (!response?.ok()) throw new Error(`${path} answered ${String(response?.status())}`);
  const cards = await page.getByTestId('feed').getByRole('listitem').count();
  if (isList && cards === 0) throw new Error(`${path} shows no listings: nothing was measured`);
  await context.close();
  const sum = (type) =>
    [...requests.values()]
      .filter((request) => type === undefined || request.type === type)
      .reduce((total, { bytes = 0 }) => total + bytes, 0);
  const photos = [...requests.values()].filter(({ type }) => type === 'Image').length;
  return {
    name,
    total: sum(),
    isJudged: isJudged && isList,
    row: {
      phone,
      page: name,
      html: kb(sum('Document')),
      scripts: kb(sum('Script')),
      styles: kb(sum('Stylesheet')),
      fonts: kb(sum('Font')),
      photos: `${kb(sum('Image'))} (${String(photos)})`,
      'total KB': kb(sum()),
    },
  };
}
const kb = (bytes) => (bytes / 1024).toFixed(1);

const media = createServer((request, response) => {
  const body = request.url?.includes('/full') ? fullPhoto : photo;
  response.writeHead(200, { 'content-type': 'image/png', 'content-length': body.length });
  response.end(body);
});
/** Everything the website needs. Returns its address. */
async function startWebsite() {
  media.listen(PORTS.media);
  const api = start('node', [
    '../api/scripts/staff-env.mjs',
    `--port=${String(PORTS.api)}`,
    `--messages=${join(tmpdir(), `celis-perf-${randomBytes(6).toString('hex')}.log`)}`,
    '--listings=60',
    `--media=http://localhost:${String(PORTS.media)}`,
  ]);
  const [apiUrl, origin] = [PORTS.api, PORTS.web].map((port) => `http://localhost:${String(port)}`);
  await Promise.all([
    finished(start('pnpm', ['exec', 'next', 'build']), 'next build'),
    answers(`${apiUrl.replace('localhost', '127.0.0.1')}/health/live`, api, 'The API'),
  ]);
  // Answers kept from an earlier run have the ids of a database that is gone.
  await rm(join(root, '.next/cache/fetch-cache'), { recursive: true, force: true });
  const web = start('node_modules/.bin/next', ['start', '--port', String(PORTS.web)], {
    NODE_ENV: 'production',
    API_URL: apiUrl.replace('localhost', '127.0.0.1'),
    SITE_URL: origin,
    MEDIA_ORIGIN: `http://localhost:${String(PORTS.media)}`,
    UPLOAD_ORIGIN: `http://localhost:${String(PORTS.media)}`,
    SESSION_SECRET: randomBytes(32).toString('base64'),
  });
  await answers(`${origin}/so`, web, 'The website');
  return origin;
}

let browser;
try {
  const origin = options.url ? new URL(options.url).origin : await startWebsite();
  // Also fills the caches: visitors rarely are the first.
  for (const page of PAGES) {
    if (page.find) {
      const html = await (await fetch(origin + page.find)).text();
      page.path = /href="(\/so\/listing\/[^"]+)"/.exec(html)?.[1];
    }
    await (await fetch(origin + page.path)).text();
  }

  const channel = process.env.PLAYWRIGHT_CHANNEL;
  browser = await chromium.launch(channel ? { channel } : {});
  // At the same time: the network is slow for each page by itself, and only bytes are judged.
  const results = [];
  for (const phone of PHONES) {
    results.push(
      ...(await Promise.all(PAGES.map((page) => measure(browser, origin, phone, page)))),
    );
  }
  console.table(results.map(({ row }) => row));
  const over = results.filter(({ total, isJudged }) => isJudged && total > BUDGET);
  for (const { name, total } of over) {
    console.error(`${name}: ${kb(total)} KB is more than ${kb(BUDGET)} KB`);
  }
  if (over.length > 0) process.exitCode = 1;
  else
    console.log(
      `Every list is within ${kb(BUDGET)} KB before scrolling, on the phone that the budget is for.`,
    );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  media.close();
  for (const child of children.filter((one) => one.exitCode === null && one.signalCode === null)) {
    child.kill('SIGTERM');
    // The API removes its containers.
    await once(child, 'exit');
  }
}
