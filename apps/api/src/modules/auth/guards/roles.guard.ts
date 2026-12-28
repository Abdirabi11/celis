import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ERROR_CODES } from '@celis/contracts';
import type { UserRole } from '@celis/contracts';

import { hasRole, ROLES_METADATA } from '../../../common/auth/auth.decorators.js';
import { AppError } from '../../../common/errors/app-error.js';

import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

/** Global guard enforcing @Roles(...). Routes without @Roles allow every signed-in user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const { user } = context.switchToHttp().getRequest<FastifyRequest>();
    if (!user) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'Sign in required');
    if (!hasRole(user, roles)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have permission to do this');
    }
    return true;
  }
}
