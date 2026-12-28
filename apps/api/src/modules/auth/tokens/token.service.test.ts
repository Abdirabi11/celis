import { generateKeyPairSync } from 'node:crypto';

import { decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';

import { parseSigningKey } from '../../../config/signing-key.js';

import { generateRefreshToken, hashRefreshToken, TokenService } from './token.service.js';

import type { AppError } from '../../../common/errors/app-error.js';
import type { AppConfig } from '../../../config/env.js';

function keyPem(kind: 'ed25519' | 'p256'): string {
  const { privateKey } =
    kind === 'ed25519'
      ? generateKeyPairSync('ed25519')
      : generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
}

function service(
  kind: 'ed25519' | 'p256' = 'ed25519',
  overrides: Partial<AppConfig['auth']['jwt']> = {},
) {
  const jwt = {
    ...parseSigningKey(keyPem(kind)),
    keyId: 'k1',
    issuer: 'celis-api',
    audience: 'celis-app',
    accessTokenTtlSec: 900,
    ...overrides,
  };
  return { svc: new TokenService({ auth: { jwt } } as unknown as AppConfig), jwt };
}

const CLAIMS = { sub: '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d', sid: 'fam-1', role: 'user' } as const;
const NOW = new Date('2026-12-15T12:00:00Z');

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as AppError).code;
  }
  return undefined;
}

describe('TokenService', () => {
  it.each([
    ['ed25519', 'EdDSA'],
    ['p256', 'ES256'],
  ] as const)('signs %s keys as %s with a kid header, and round-trips', async (kind, alg) => {
    const { svc } = service(kind);
    const { token, expiresIn } = await svc.issueAccessToken(CLAIMS, NOW);
    expect(expiresIn).toBe(900);
    expect(decodeProtectedHeader(token)).toEqual({ alg, kid: 'k1', typ: 'JWT' });
    await expect(svc.verifyAccessToken(token, NOW)).resolves.toEqual(CLAIMS);
  });

  it('expires after 15 minutes with ACCESS_TOKEN_EXPIRED', async () => {
    const { svc } = service();
    const { token } = await svc.issueAccessToken(CLAIMS, NOW);
    await expect(svc.verifyAccessToken(token, new Date(NOW.getTime() + 899_000))).resolves.toEqual(
      CLAIMS,
    );
    expect(await errorCode(svc.verifyAccessToken(token, new Date(NOW.getTime() + 901_000)))).toBe(
      'ACCESS_TOKEN_EXPIRED',
    );
  });

  it('rejects tokens signed by another key, kid, issuer or audience', async () => {
    const { svc } = service();
    const other = service();
    const { token: foreign } = await other.svc.issueAccessToken(CLAIMS, NOW);
    expect(await errorCode(svc.verifyAccessToken(foreign, NOW))).toBe('UNAUTHENTICATED');

    for (const override of [{ keyId: 'k2' }, { issuer: 'evil' }, { audience: 'other-app' }]) {
      const { jwt } = service();
      const signer = new TokenService({
        auth: { jwt: { ...jwt, ...override } },
      } as unknown as AppConfig);
      const verifier = new TokenService({ auth: { jwt } } as unknown as AppConfig);
      const { token } = await signer.issueAccessToken(CLAIMS, NOW);
      expect(await errorCode(verifier.verifyAccessToken(token, NOW))).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects alg=none, garbage and tampered tokens', async () => {
    const { svc } = service();
    const { token } = await svc.issueAccessToken(CLAIMS, NOW);
    const [header, , signature] = token.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ...CLAIMS, role: 'admin' })).toString(
      'base64url',
    );
    const unsigned = `${Buffer.from('{"alg":"none","kid":"k1"}').toString('base64url')}.${forgedPayload}.`;
    for (const bad of [
      'garbage',
      `${header ?? ''}.${forgedPayload}.${signature ?? ''}`,
      unsigned,
    ]) {
      expect(await errorCode(svc.verifyAccessToken(bad, NOW))).toBe('UNAUTHENTICATED');
    }
  });

  it('rejects tokens with malformed claims', async () => {
    const { svc, jwt } = service();
    const iat = Math.floor(NOW.getTime() / 1000);
    const token = await new SignJWT({ sid: 'fam-1', role: 'superuser' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'k1' })
      .setSubject(CLAIMS.sub)
      .setIssuer('celis-api')
      .setAudience('celis-app')
      .setIssuedAt(iat)
      .setExpirationTime(iat + 60)
      .sign(jwt.privateKey);
    expect(await errorCode(svc.verifyAccessToken(token, NOW))).toBe('UNAUTHENTICATED');
  });
});

describe('refresh tokens', () => {
  it('are 256-bit base64url strings, unique, stored only as SHA-256', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(hashRefreshToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(a)).toBe(hashRefreshToken(a));
    expect(hashRefreshToken(a)).not.toBe(hashRefreshToken(b));
  });
});
