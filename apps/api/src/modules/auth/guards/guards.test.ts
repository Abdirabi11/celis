import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { CurrentUser, hasRole, Public, Roles } from '../../../common/auth/auth.decorators.js';
import { StaffOnly } from '../../../common/auth/staff.js';

import { bearerToken, JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';

import type { AppError } from '../../../common/errors/app-error.js';
import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';
import type { PrismaService } from '../../../infra/prisma/prisma.service.js';
import type { SessionService } from '../sessions/session.service.js';
import type { TokenService } from '../tokens/token.service.js';
import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

const USER_ID = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';

function context(
  request: Partial<FastifyRequest>,
  decorate?: (target: object, key: string, descriptor: PropertyDescriptor) => void,
): ExecutionContext {
  const handler = (): void => undefined;
  decorate?.(handler, 'handler', { value: handler });
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function dbUser(status: string, role = 'user') {
  return {
    id: USER_ID,
    role,
    status,
    trustScore: 50,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
}

function jwtGuard(
  options: {
    status?: string;
    revoked?: boolean;
    redisDown?: boolean;
    verify?: () => Promise<unknown>;
  } = {},
) {
  const tokens = {
    verifyAccessToken:
      options.verify ?? (() => Promise.resolve({ sub: USER_ID, sid: 'fam-1', role: 'user' })),
  } as unknown as TokenService;
  const sessions = {
    isFamilyRevoked: () =>
      options.redisDown
        ? Promise.reject(new Error('redis down'))
        : Promise.resolve(options.revoked ?? false),
  } as unknown as SessionService;
  const prisma = {
    user: { findUnique: () => Promise.resolve(options.status ? dbUser(options.status) : null) },
  } as unknown as PrismaService;
  return new JwtAuthGuard(new Reflector(), tokens, sessions, prisma);
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as AppError).code;
  }
  return undefined;
}

describe('bearerToken', () => {
  it('extracts the token', () => {
    expect(bearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(bearerToken('bearer abc')).toBe('abc');
    expect(bearerToken(undefined)).toBeUndefined();
    expect(bearerToken('')).toBeUndefined();
  });

  it.each(['Basic abc', 'Bearer', 'Bearer a b', 'abc'])('rejects %j', (header) => {
    expect(() => bearerToken(header)).toThrow(
      expect.objectContaining({ code: 'UNAUTHENTICATED' }) as AppError,
    );
  });
});

describe('JwtAuthGuard', () => {
  it('attaches the user for a valid token', async () => {
    const request: Partial<FastifyRequest> = { headers: { authorization: 'Bearer t' } };
    await expect(jwtGuard({ status: 'active' }).canActivate(context(request))).resolves.toBe(true);
    expect(request.user).toMatchObject({
      id: USER_ID,
      role: 'user',
      status: 'active',
      sessionFamilyId: 'fam-1',
    });
  });

  it('requires a token on non-public routes', async () => {
    expect(await codeOf(jwtGuard({ status: 'active' }).canActivate(context({ headers: {} })))).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('blocks banned and suspended users with specific codes', async () => {
    const request = { headers: { authorization: 'Bearer t' } };
    expect(await codeOf(jwtGuard({ status: 'banned' }).canActivate(context(request)))).toBe(
      'ACCOUNT_BANNED',
    );
    expect(await codeOf(jwtGuard({ status: 'suspended' }).canActivate(context(request)))).toBe(
      'ACCOUNT_SUSPENDED',
    );
    expect(await codeOf(jwtGuard({ status: 'deleted' }).canActivate(context(request)))).toBe(
      'UNAUTHENTICATED',
    );
    // Limited accounts can still sign in (their rate limits are tighter).
    await expect(jwtGuard({ status: 'limited' }).canActivate(context(request))).resolves.toBe(true);
  });

  it('rejects revoked session families and unknown users', async () => {
    const request = { headers: { authorization: 'Bearer t' } };
    expect(
      await codeOf(jwtGuard({ status: 'active', revoked: true }).canActivate(context(request))),
    ).toBe('UNAUTHENTICATED');
    expect(await codeOf(jwtGuard({}).canActivate(context(request)))).toBe('UNAUTHENTICATED');
  });

  it('fails closed with 503 when the revocation store is down', async () => {
    const request = { headers: { authorization: 'Bearer t' } };
    const guard = jwtGuard({ status: 'active', redisDown: true });
    // Silence the guard's error log.
    (guard as unknown as { logger: { error: () => void } }).logger = { error: () => undefined };
    expect(await codeOf(guard.canActivate(context(request)))).toBe('SERVICE_UNAVAILABLE');
  });

  it('lets anonymous requests through on @Public routes and ignores bad tokens there', async () => {
    const anonymous: Partial<FastifyRequest> = { headers: {} };
    await expect(jwtGuard().canActivate(context(anonymous, Public()))).resolves.toBe(true);
    expect(anonymous.user).toBeUndefined();

    const badToken: Partial<FastifyRequest> = { headers: { authorization: 'Bearer x' } };
    const guard = jwtGuard({ verify: () => Promise.reject(new Error('bad')) });
    await expect(guard.canActivate(context(badToken, Public()))).resolves.toBe(true);
    expect(badToken.user).toBeUndefined();

    const signedIn: Partial<FastifyRequest> = { headers: { authorization: 'Bearer t' } };
    await expect(
      jwtGuard({ status: 'active' }).canActivate(context(signedIn, Public())),
    ).resolves.toBe(true);
    expect(signedIn.user?.id).toBe(USER_ID);
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const as = (role: AuthenticatedUser['role']): Partial<FastifyRequest> => ({
    user: { id: USER_ID, role, status: 'active', trustTier: 'new', sessionFamilyId: 'f' },
  });

  it('allows routes without @Roles', () => {
    expect(guard.canActivate(context(as('user')))).toBe(true);
  });

  it('enforces @Roles, with admins passing everything', () => {
    const moderatorsOnly = Roles('moderator');
    expect(guard.canActivate(context(as('moderator'), moderatorsOnly))).toBe(true);
    expect(guard.canActivate(context(as('admin'), moderatorsOnly))).toBe(true);
    expect(() => guard.canActivate(context(as('user'), moderatorsOnly))).toThrow(
      expect.objectContaining({ code: 'FORBIDDEN', status: 403 }) as AppError,
    );
    expect(() => guard.canActivate(context(as('pro'), moderatorsOnly))).toThrow(
      expect.objectContaining({ code: 'FORBIDDEN' }) as AppError,
    );
    expect(() => guard.canActivate(context({}, moderatorsOnly))).toThrow(
      expect.objectContaining({ code: 'UNAUTHENTICATED' }) as AppError,
    );
  });

  it('hasRole', () => {
    expect(hasRole({ role: 'pro' }, ['pro', 'moderator'])).toBe(true);
    expect(hasRole({ role: 'user' }, ['pro'])).toBe(false);
    expect(hasRole({ role: 'admin' }, [])).toBe(true);
  });

  it('ranks senior moderators between moderators and admins', () => {
    expect(hasRole({ role: 'senior_moderator' }, ['moderator'])).toBe(true);
    expect(hasRole({ role: 'moderator' }, ['senior_moderator'])).toBe(false);
    expect(hasRole({ role: 'senior_moderator' }, ['admin'])).toBe(false);
  });

  it('asks staff for the second factor, again after 12 hours', () => {
    const open = (role: AuthenticatedUser['role'], hoursAgo?: number) => {
      const request = as(role);
      if (request.user && hoursAgo !== undefined) {
        request.user.twoFactorAt = new Date(Date.now() - hoursAgo * 3_600_000);
      }
      return () => guard.canActivate(context(request, StaffOnly()));
    };
    expect(open('moderator', 11.9)()).toBe(true);
    const required = expect.objectContaining({ code: 'TWO_FACTOR_REQUIRED' }) as AppError;
    expect(open('moderator', 12)).toThrow(required);
    expect(open('admin')).toThrow(required);
    // Others learn nothing about a second factor.
    expect(open('user', 1)).toThrow(expect.objectContaining({ code: 'FORBIDDEN' }) as AppError);
  });

  it('exports a CurrentUser decorator', () => {
    expect(typeof CurrentUser).toBe('function');
  });
});
