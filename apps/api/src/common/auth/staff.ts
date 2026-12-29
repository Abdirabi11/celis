import { applyDecorators, createParamDecorator, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';

import {
  ERROR_CODES,
  ErrorResponseSchema,
  STAFF_ROLES,
  TWO_FACTOR_TTL_SEC,
} from '@celis/contracts';
import type { StaffRole, UserRole } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { Roles } from './auth.decorators.js';

import type { AuthenticatedUser } from '../request-context/request-context.js';
import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

export const TWO_FACTOR_METADATA = 'celis:two-factor';

/** Position in STAFF_ROLES from 1; 0 for everybody else. */
export function staffRank(role: UserRole): number {
  return (STAFF_ROLES as readonly UserRole[]).indexOf(role) + 1;
}

/** Whether this login passed the second factor recently enough. */
export function passedTwoFactor(
  user: Pick<AuthenticatedUser, 'twoFactorAt'>,
  now = new Date(),
): boolean {
  return (
    user.twoFactorAt !== undefined &&
    now.getTime() - user.twoFactorAt.getTime() < TWO_FACTOR_TTL_SEC * 1000
  );
}

/** Staff who may see more than the public does. Without the second factor they are normal users. */
export function isVerifiedStaff(user: AuthenticatedUser | undefined): boolean {
  return user !== undefined && staffRank(user.role) > 0 && passedTwoFactor(user);
}

/** For every route under /v1/admin: this role or a higher one, with the second factor. */
export const StaffOnly = (role: StaffRole = 'moderator'): MethodDecorator & ClassDecorator =>
  applyDecorators(
    Roles(role),
    SetMetadata(TWO_FACTOR_METADATA, true),
    ApiBearerAuth(),
    ApiResponse({ status: 401, standardSchema: ErrorResponseSchema }),
    ApiResponse({
      status: 403,
      standardSchema: ErrorResponseSchema,
      description: 'FORBIDDEN, TWO_FACTOR_REQUIRED',
    }),
  );

/** Who acts, for the audit log. */
export interface StaffActor {
  id: string;
  role: UserRole;
  ip: string;
}

export const CurrentStaff = createParamDecorator(
  (_data: unknown, context: ExecutionContext): StaffActor => {
    const { user, ip } = context.switchToHttp().getRequest<FastifyRequest>();
    if (!user) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');
    return { id: user.id, role: user.role, ip };
  },
);
