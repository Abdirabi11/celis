import { createHash, randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';

import { ERROR_CODES, USER_ROLES } from '@celis/contracts';
import type { UserRole } from '@celis/contracts';

import { AppError } from '../../../common/errors/app-error.js';
import { InjectConfig } from '../../../config/config.module.js';

import type { AppConfig, AuthConfig } from '../../../config/env.js';

export interface AccessTokenClaims {
  /** User ID. */
  sub: string;
  /** Session family ID (one login on one device). */
  sid: string;
  role: UserRole;
  /** Staff: when this login passed the second factor. */
  twoFactorAt?: Date | undefined;
}

export interface IssuedAccessToken {
  token: string;
  expiresIn: number;
}

/** Refresh tokens: 256 random bits, base64url (43 chars). Only the SHA-256 is stored. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * SHA-256, hex. A plain hash (no secret) is enough: the token has 256 bits of
 * entropy, so it cannot be brute-forced from a database dump.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Signs and verifies access tokens: short-lived JWTs (EdDSA or ES256, chosen by
 * the key type) with a `kid` header so keys can be rotated.
 */
@Injectable()
export class TokenService {
  private readonly jwt: AuthConfig['jwt'];

  constructor(@InjectConfig() config: AppConfig) {
    this.jwt = config.auth.jwt;
  }

  async issueAccessToken(claims: AccessTokenClaims, now = new Date()): Promise<IssuedAccessToken> {
    const iat = Math.floor(now.getTime() / 1000);
    const token = await new SignJWT({
      sid: claims.sid,
      role: claims.role,
      ...(claims.twoFactorAt ? { tfa: Math.floor(claims.twoFactorAt.getTime() / 1000) } : {}),
    })
      .setProtectedHeader({ alg: this.jwt.algorithm, kid: this.jwt.keyId, typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(this.jwt.issuer)
      .setAudience(this.jwt.audience)
      .setIssuedAt(iat)
      .setExpirationTime(iat + this.jwt.accessTokenTtlSec)
      .sign(this.jwt.privateKey);
    return { token, expiresIn: this.jwt.accessTokenTtlSec };
  }

  /**
   * Verifies signature, algorithm, kid, issuer, audience and expiry.
   * Expired → ACCESS_TOKEN_EXPIRED (the client should refresh); anything else → UNAUTHENTICATED.
   */
  async verifyAccessToken(token: string, now = new Date()): Promise<AccessTokenClaims> {
    try {
      const { payload, protectedHeader } = await jwtVerify(token, this.jwt.publicKey, {
        algorithms: [this.jwt.algorithm],
        issuer: this.jwt.issuer,
        audience: this.jwt.audience,
        currentDate: now,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      // TODO(key-rotation): accept a previous key ID during a rotation window.
      if (protectedHeader.kid !== this.jwt.keyId) throw new Error('unknown kid');
      const { sub, sid, role, tfa } = payload;
      if (
        typeof sub !== 'string' ||
        typeof sid !== 'string' ||
        typeof role !== 'string' ||
        !(USER_ROLES as readonly string[]).includes(role)
      ) {
        throw new Error('malformed claims');
      }
      return {
        sub,
        sid,
        role: role as UserRole,
        ...(typeof tfa === 'number' ? { twoFactorAt: new Date(tfa * 1000) } : {}),
      };
    } catch (error) {
      if (error instanceof joseErrors.JWTExpired) {
        throw new AppError(ERROR_CODES.ACCESS_TOKEN_EXPIRED, 'Access token expired', {
          cause: error,
        });
      }
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Invalid access token', { cause: error });
    }
  }
}
