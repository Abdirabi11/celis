import { createParamDecorator, SetMetadata } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { UserRole } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import type { AuthenticatedUser } from '../request-context/request-context.js';
import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

export const PUBLIC_ROUTE_METADATA = 'celis:public';
export const ROLES_METADATA = 'celis:roles';

/**
 * Opts a route (or controller) out of authentication. Every other route needs
 * a valid access token. A token sent to a public route is still read, so
 * `@CurrentUser({ optional: true })` works there.
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(PUBLIC_ROUTE_METADATA, true);

/**
 * Restricts a route to these roles. Admins pass every role check, and senior
 * moderators every check for moderators. Admin routes use @StaffOnly (staff.ts).
 */
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_METADATA, roles);

/**
 * The signed-in user. Throws UNAUTHENTICATED if there is none (cannot happen on
 * non-public routes). Pass `{ optional: true }` on public routes.
 */
export const CurrentUser = createParamDecorator(
  (options: { optional?: boolean } | undefined, context: ExecutionContext) => {
    const user = context.switchToHttp().getRequest<FastifyRequest>().user;
    if (!user && options?.optional !== true) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');
    }
    return user;
  },
);

/** Role check used by RolesGuard. */
export function hasRole(
  user: Pick<AuthenticatedUser, 'role'>,
  allowed: readonly UserRole[],
): boolean {
  return (
    user.role === 'admin' ||
    allowed.includes(user.role) ||
    (user.role === 'senior_moderator' && allowed.includes('moderator'))
  );
}
