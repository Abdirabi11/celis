import { Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ERROR_CODES } from '@celis/contracts';

import { PUBLIC_ROUTE_METADATA } from '../../../common/auth/auth.decorators.js';
import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { assertUserCanSignIn, toAuthenticatedUser } from '../auth.service.js';
import { SessionService } from '../sessions/session.service.js';
import { TokenService } from '../tokens/token.service.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

/** Extracts the token from `Authorization: Bearer <token>`; undefined when absent. */
export function bearerToken(header: string | string[] | undefined): string | undefined {
  if (header === undefined || header === '') return undefined;
  const match =
    typeof header === 'string' ? /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(header) : null;
  if (!match?.[1]) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Authorization must be "Bearer <token>"');
  }
  return match[1];
}

/**
 * Global guard (after DeviceIdGuard, before RolesGuard and RateLimitGuard, so
 * rate limits can key on the user). Verifies the access token, rejects revoked
 * session families, and loads the user fresh from the database so bans and
 * suspensions take effect immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger('JwtAuth');

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC_ROUTE_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<FastifyRequest>();

    if (isPublic) {
      // Optional authentication: a bad or expired token on a public route is ignored.
      try {
        const token = bearerToken(request.headers.authorization);
        if (token) request.user = await this.authenticate(token);
      } catch {
        request.user = undefined;
      }
      return true;
    }

    const token = bearerToken(request.headers.authorization);
    if (!token) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');
    request.user = await this.authenticate(token);
    return true;
  }

  private async authenticate(token: string): Promise<AuthenticatedUser> {
    const claims = await this.tokens.verifyAccessToken(token);
    let revoked: boolean;
    try {
      revoked = await this.sessions.isFamilyRevoked(claims.sid);
    } catch (error) {
      // Fail closed: without Redis we cannot know whether the session was revoked.
      this.logger.error({ err: error }, 'Revocation check unavailable');
      throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Service temporarily unavailable', {
        cause: error,
      });
    }
    if (revoked)
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Session has ended. Sign in again.');

    const user = await this.prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');
    assertUserCanSignIn(user);
    return toAuthenticatedUser(user, claims.sid, new Date(), claims.twoFactorAt);
  }
}
