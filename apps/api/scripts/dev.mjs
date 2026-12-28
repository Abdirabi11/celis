#!/usr/bin/env node
// `pnpm --filter @celis/api dev` (API) and `worker:dev` (background worker): compile once, then run `tsc --watch` and
// `node --watch` side by side. Uses only the TypeScript compiler and Node's
// built-in watcher (no SWC/esbuild, so no extra build-script approvals).
import { spawn, spawnSync } from 'node:child_process';

const entry = process.argv[2] ?? 'dist/main.js';
const tsc = ['exec', 'tsc', '-p', 'tsconfig.build.json'];

const initial = spawnSync('pnpm', tsc, { stdio: 'inherit' });
if (initial.status !== 0) process.exit(initial.status ?? 1);

const children = [
  spawn('pnpm', [...tsc, '--watch', '--preserveWatchOutput'], { stdio: 'inherit' }),
  spawn(
    process.execPath,
    ['--enable-source-maps', '--watch-path=dist', '--env-file-if-exists=.env', entry],
    { stdio: 'inherit' },
  ),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 3000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
