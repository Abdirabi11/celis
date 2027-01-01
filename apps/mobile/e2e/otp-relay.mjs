// Hands the codes that the API prints in development to Maestro. Nothing is added to the API:
//
//   pnpm --filter @celis/api dev 2>&1 | node apps/mobile/e2e/otp-relay.mjs
//
// GET http://localhost:3999/code?phone=%2B252612345678 waits for the next code of that number.
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';

const PORT = 3999;
const WAIT_MS = 20_000;

/** Codes nobody has asked for yet, by phone number. */
const codes = new Map();
/** Requests that came before their code. */
const waiting = new Map();

createInterface({ input: process.stdin }).on('line', (line) => {
  process.stdout.write(`${line}\n`);
  const [, phone, code] = /\[sms:console\] to (\+\d+): .*?(?<!\d)(\d{6})(?!\d)/.exec(line) ?? [];
  if (!phone) return;
  const answer = waiting.get(phone);
  waiting.delete(phone);
  if (answer) answer(code);
  else codes.set(phone, code);
});

const server = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  const phone = searchParams.get('phone');
  if (pathname !== '/code' || !phone) {
    response.writeHead(404).end();
    return;
  }
  const code = codes.get(phone);
  codes.delete(phone);
  if (code) {
    response.end(code);
    return;
  }
  const timer = setTimeout(() => {
    waiting.delete(phone);
    response.writeHead(504).end();
  }, WAIT_MS);
  waiting.set(phone, (next) => {
    clearTimeout(timer);
    response.end(next);
  });
});
// Only this computer: these codes sign people in.
server.listen(PORT, '127.0.0.1');

process.stdin.on('end', () => {
  server.close();
  server.closeAllConnections();
});
