// A production build with a real API in throwaway containers, for everything that measures the website:
// perf-budget.mjs, perf-measure.mjs and lhci.mjs. Needs Docker. Started by itself it stays until Ctrl+C,
// and prints its address, so that several measurements can share it (--url=…):
//   node scripts/website.mjs
/* eslint-disable no-console -- the address is the result */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import sharp from 'sharp';

const PORTS = { api: 3194, web: 3195, media: 3196 };
const root = join(import.meta.dirname, '..');

/** The largest that the worker makes (blueprint §1.4), in bytes: every photo is the worst case. */
const PHOTOS = {
  card: { width: 400, bytes: 25_000, format: 'webp' },
  full: { width: 1080, bytes: 120_000, format: 'webp' },
  fullAvif: { width: 1080, bytes: 120_000, format: 'avif' },
};

/** A real picture of exactly so many bytes: decoders ignore what follows it. One grey pixel would never count as "largest paint". */
async function makePhoto({ width, bytes, format }) {
  const cells = 48;
  const colours = Buffer.from(
    Array.from({ length: cells * cells * 3 }, (_, i) => (i * 7919) % 256),
  );
  const picture = await sharp(colours, { raw: { width: cells, height: cells, channels: 3 } })
    .resize(width, width, { kernel: 'cubic' })
    .png()
    .toBuffer();
  const noise = await sharp({
    create: {
      width,
      height: width,
      channels: 3,
      background: '#808080',
      noise: { type: 'gaussian', mean: 128, sigma: 12 },
    },
  })
    .png()
    .toBuffer();
  const source = await sharp(picture)
    .composite([{ input: noise, blend: 'overlay' }])
    .png()
    .toBuffer();
  let best;
  for (let [low, high] = [1, 95]; low <= high;) {
    const quality = Math.floor((low + high) / 2);
    const body = await sharp(source).toFormat(format, { quality, effort: 2 }).toBuffer();
    if (body.length <= bytes) {
      best = body;
      low = quality + 1;
    } else high = quality - 1;
  }
  if (!best)
    throw new Error(`No ${format} of ${String(width)} px fits into ${String(bytes)} bytes`);
  return {
    body: Buffer.concat([best, Buffer.alloc(bytes - best.length)]),
    type: `image/${format}`,
  };
}

async function startMedia() {
  const made = Object.fromEntries(
    await Promise.all(
      Object.entries(PHOTOS).map(async ([name, wanted]) => [name, await makePhoto(wanted)]),
    ),
  );
  const server = createServer((request, response) => {
    const name = /\/(\w+)\.webp$/.exec(request.url ?? '')?.[1] ?? 'card';
    const { body, type } = made[name] ?? made.card;
    // As from the CDN.
    response.writeHead(200, {
      'content-type': type,
      'content-length': body.length,
      'cache-control': 'public, max-age=31536000, immutable',
      'access-control-allow-origin': '*',
    });
    response.end(body);
  });
  server.listen(PORTS.media);
  await once(server, 'listening');
  return server;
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

/**
 * Returns its address, `stop()`, and `signIn()`: a cookie of a new user, as a `cookie` header.
 * `build: false` uses the build that is there.
 */
export async function startWebsite({ build = true } = {}) {
  const children = [];
  let media;
  /** Its output is shown only when it fails. */
  const start = (command, args, env = {}) => {
    const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env } });
    children.push(child);
    child.log = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (text) => (child.log += text));
    return child;
  };
  const stop = async () => {
    media?.close();
    for (const child of children.filter(
      (one) => one.exitCode === null && one.signalCode === null,
    )) {
      child.kill('SIGTERM');
      // The API removes its containers.
      await once(child, 'exit');
    }
  };
  // Also while it is starting: nothing of it should stay behind.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => void stop().then(() => process.exit(1)));
  }
  try {
    media = await startMedia();
    const messages = join(tmpdir(), `celis-perf-${randomBytes(6).toString('hex')}.log`);
    const api = start('node', [
      '../api/scripts/staff-env.mjs',
      `--port=${String(PORTS.api)}`,
      `--messages=${messages}`,
      '--listings=60',
      `--media=http://localhost:${String(PORTS.media)}`,
    ]);
    const [apiUrl, origin] = [
      `http://127.0.0.1:${String(PORTS.api)}`,
      `http://localhost:${String(PORTS.web)}`,
    ];
    await Promise.all([
      build ? finished(start('pnpm', ['exec', 'next', 'build']), 'next build') : undefined,
      answers(`${apiUrl}/health/live`, api, 'The API'),
    ]);
    // Answers kept from an earlier run have the ids of a database that is gone.
    await rm(join(root, '.next/cache/fetch-cache'), { recursive: true, force: true });
    const web = start('node_modules/.bin/next', ['start', '--port', String(PORTS.web)], {
      NODE_ENV: 'production',
      API_URL: apiUrl,
      SITE_URL: origin,
      MEDIA_ORIGIN: `http://localhost:${String(PORTS.media)}`,
      UPLOAD_ORIGIN: `http://localhost:${String(PORTS.media)}`,
      SESSION_SECRET: randomBytes(32).toString('base64'),
    });
    await answers(`${origin}/so`, web, 'The website');
    return { origin, stop, signIn: () => signIn(origin, messages) };
  } catch (error) {
    await stop();
    throw error;
  }
}

/** The way people do it, with a number made for tests. */
async function signIn(origin, messages) {
  const phone = '+252612360001';
  const cookies = new Map();
  const post = async (path, body) => {
    const response = await fetch(origin + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      },
      body: JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      cookies.set(name, value);
    }
    return response;
  };
  const before = readFileSync(messages, 'utf8').length;
  await post('/api/auth/otp/request', { phone, locale: 'so' });
  let code;
  for (let tries = 0; !code && tries < 40; tries++) {
    await sleep(250);
    code = /\b\d{6}\b(?!\d)/.exec(readFileSync(messages, 'utf8').slice(before))?.[0];
  }
  const login = await (await fetch(`${origin}/so/login`)).text();
  const [terms, privacy] = ['termsVersion', 'privacyVersion'].map(
    (name) => new RegExp(`${name}\\\\*":\\\\*"([^"\\\\]+)`).exec(login)?.[1],
  );
  const answer = await post('/api/auth/otp/verify', {
    phone,
    code,
    consent: { termsVersion: terms, privacyVersion: privacy },
  });
  if (!answer.ok) throw new Error(`Could not sign in: ${await answer.text()}`);
  return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
}

/** The address of a page that shows one listing. */
export async function findListingPath(origin) {
  const html = await (await fetch(`${origin}/so`)).text();
  const path = /href="(\/so\/listing\/[^"]+)"/.exec(html)?.[1];
  if (!path) throw new Error('The home page shows no listings');
  return path;
}

if (import.meta.filename === process.argv[1]) {
  const site = await startWebsite({ build: !process.argv.includes('--no-build') });
  const cookie = await site.signIn();
  console.log(JSON.stringify({ origin: site.origin, cookie }));
}
