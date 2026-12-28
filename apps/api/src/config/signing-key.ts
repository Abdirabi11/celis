import { createPrivateKey, createPublicKey } from 'node:crypto';

import type { KeyObject } from 'node:crypto';

export type JwtAlgorithm = 'EdDSA' | 'ES256';

export interface SigningKey {
  privateKey: KeyObject;
  publicKey: KeyObject;
  algorithm: JwtAlgorithm;
}

/**
 * Parses JWT_PRIVATE_KEY: a PKCS#8 PEM private key, given either base64-encoded
 * (one line, recommended for .env files and secret managers) or as PEM with
 * literal "\n" escapes. Ed25519 → EdDSA, P-256 → ES256; anything else is refused.
 * Error messages never include key material.
 */
export function parseSigningKey(value: string): SigningKey {
  const trimmed = value.trim();
  const pem = trimmed.startsWith('-----BEGIN')
    ? trimmed.replaceAll('\\n', '\n')
    : Buffer.from(trimmed, 'base64').toString('utf8');
  if (!pem.includes('PRIVATE KEY-----')) {
    throw new Error('must be a PKCS#8 PEM private key (base64-encoded or with \\n escapes)');
  }
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(pem);
  } catch {
    throw new Error('could not be parsed as a PEM private key');
  }
  const publicKey = createPublicKey(privateKey);
  if (privateKey.asymmetricKeyType === 'ed25519') {
    return { privateKey, publicKey, algorithm: 'EdDSA' };
  }
  if (
    privateKey.asymmetricKeyType === 'ec' &&
    privateKey.asymmetricKeyDetails?.namedCurve === 'prime256v1'
  ) {
    return { privateKey, publicKey, algorithm: 'ES256' };
  }
  throw new Error('must be an Ed25519 (EdDSA) or P-256 (ES256) key');
}
