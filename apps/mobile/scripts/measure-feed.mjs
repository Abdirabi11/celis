#!/usr/bin/env node
// Scrolls the feed on a connected phone or emulator for about 30 seconds and reports how smooth it
// was and how much memory the app took. README, "Speed", says how to prepare it.
//   pnpm --filter @celis/mobile run measure [so.celis.app.dev]
/* eslint-disable no-console -- a command line tool */
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

import { median, readFrames, readJsFps, readMemory } from './feed-report.ts';

const SWIPES = 40;
/** Down the list, and now and then back up: cards are then drawn from memory. */
const isBack = (swipe) => swipe % 5 === 4;

const app = process.argv[2] ?? 'so.celis.app.dev';
const adb = (...args) =>
  execFileSync('adb', ['shell', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

let size;
try {
  size = /(\d+)x(\d+)\s*$/.exec(adb('wm', 'size').trim());
} catch (error) {
  console.error(
    error.code === 'ENOENT'
      ? 'adb is missing: README, "Prepare the computer".'
      : 'No phone answers. `adb devices` must list exactly one.',
  );
  process.exit(1);
}
const [width, height] = [Number(size[1]), Number(size[2])];
const x = String(Math.round(width / 2));
const [low, high] = [String(Math.round(height * 0.75)), String(Math.round(height * 0.3))];

if (readMemory(adb('dumpsys', 'meminfo', app)) === null) {
  console.error(`${app} is not running. Open it on the home screen first.`);
  process.exit(1);
}

console.log('Scrolling. Do not touch the phone.');
adb('logcat', '-c');
adb('dumpsys', 'gfxinfo', app, 'reset');
for (let swipe = 0; swipe < SWIPES; swipe++) {
  const [from, to] = isBack(swipe) ? [high, low] : [low, high];
  adb('input', 'swipe', x, from, x, to, '180');
  // The list still rolls: the next swipe comes before it stops.
  await sleep(350);
}
const frames = readFrames(adb('dumpsys', 'gfxinfo', app));
const memory = readMemory(adb('dumpsys', 'meminfo', app));
const js = readJsFps(adb('logcat', '-d', '-s', 'ReactNativeJS'));

const ms = (value) => (value === null ? 'unknown' : `${String(value)} ms`);
const share = frames.total ? ((frames.janky ?? 0) / frames.total) * 100 : null;
console.log(`
Frames drawn     ${String(frames.total ?? 'unknown')}
Late frames      ${share === null ? 'unknown' : `${share.toFixed(1)} %`}
Time per frame   half of them under ${ms(frames.p50)}, 90 % under ${ms(frames.p90)}, 99 % under ${ms(frames.p99)}
JavaScript       ${js.length === 0 ? 'unknown: the app was built without EXPO_PUBLIC_MEASURE=1' : `${String(median(js))} fps (median), ${String(js[0])} fps (lowest second)`}
Memory           ${memory === null ? 'unknown' : `${String(memory)} MB`}

60 fps means 16.7 ms per frame.`);
