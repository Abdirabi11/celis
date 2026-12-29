#!/usr/bin/env node
// Prints fresh auth secrets as .env lines. Nothing is written to disk.
//   pnpm --filter @celis/api auth:keygen            # Ed25519 (EdDSA), the default
//   pnpm --filter @celis/api auth:keygen -- --es256 # P-256 (ES256)
// Paste the output into apps/api/.env (local) or your secret manager (staging/prod).
// Changing JWT_PRIVATE_KEY signs everyone out at their next request: give it a new JWT_KEY_ID.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const es256 = process.argv.includes('--es256');
const { privateKey } = es256
  ? generateKeyPairSync('ec', { namedCurve: 'P-256' })
  : generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');

process.stdout.write(
  [
    `JWT_KEY_ID=${es256 ? 'es256' : 'ed25519'}-${date}-${randomBytes(3).toString('hex')}`,
    `JWT_PRIVATE_KEY=${Buffer.from(pem).toString('base64')}`,
    `OTP_HMAC_SECRET=${randomBytes(32).toString('base64url')}`,
    `TOTP_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
    '',
  ].join('\n'),
);
