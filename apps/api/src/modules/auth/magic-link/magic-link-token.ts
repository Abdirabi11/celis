import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const ID_BYTES = 16;
const SECRET_BYTES = 32;

/**
 * Link token: the request's UUID (to find the row) followed by 256 random
 * bits, base64url (64 characters). Only the SHA-256 of the random part is stored.
 */
export function createMagicLinkToken(requestId: string): { token: string; secretHash: string } {
  const secret = randomBytes(SECRET_BYTES);
  const id = Buffer.from(requestId.replaceAll('-', ''), 'hex');
  return { token: Buffer.concat([id, secret]).toString('base64url'), secretHash: hash(secret) };
}

/** Splits a token; null if it is malformed. */
export function parseMagicLinkToken(
  token: string,
): { requestId: string; secretHash: string } | null {
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.length !== ID_BYTES + SECRET_BYTES) return null;
  const hex = bytes.subarray(0, ID_BYTES).toString('hex');
  const requestId = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return { requestId, secretHash: hash(bytes.subarray(ID_BYTES)) };
}

export function hashesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * The URL in the email. The token goes in the fragment, which browsers never
 * send: it stays out of web-server and CDN logs and Referer headers. The page
 * reads it and POSTs it, so mail scanners that open links cannot use it up.
 */
export function magicLinkUrl(baseUrl: string, token: string, purpose: 'login' | 'link'): string {
  const url = new URL(baseUrl);
  url.hash = new URLSearchParams({ token, purpose }).toString();
  return url.toString();
}

function hash(secret: Buffer): string {
  return createHash('sha256').update(secret).digest('hex');
}
