import { createParamDecorator, SetMetadata } from '@nestjs/common';

import { DeviceIdSchema, ERROR_CODES } from '@celis/contracts';
import type { TrustTier, UserRole, UserStatus } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

/** The signed-in user, set by JwtAuthGuard from the access token and a fresh DB read. */
export interface AuthenticatedUser {
  id: string;
  role: UserRole;
  status: UserStatus;
  trustTier: TrustTier;
  /** Refresh-token family (one login on one device) the access token belongs to. */
  sessionFamilyId: string;
  /** Staff: when this login passed the second factor. */
  twoFactorAt?: Date;
}

export const REQUIRE_DEVICE_ID_METADATA = 'celis:require-device-id';

/** The route rejects requests without X-Device-Id (DEVICE_ID_REQUIRED). */
export const RequireDeviceId = (): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRE_DEVICE_ID_METADATA, true);

declare module 'fastify' {
  interface FastifyRequest {
    /** Validated X-Device-Id header (lower-cased UUID), when the client sent one. */
    deviceId?: string;
    user?: AuthenticatedUser;
  }
}

/**
 * Parses the X-Device-Id header. Absent → undefined (health probes, curl).
 * Present but not a single UUID → INVALID_DEVICE_ID, so a broken client is
 * noticed instead of silently sharing one rate-limit bucket with everyone.
 */
export function parseDeviceId(header: string | string[] | undefined): string | undefined {
  if (header === undefined || header === '') return undefined;
  if (Array.isArray(header) || !DeviceIdSchema.safeParse(header).success) {
    throw new AppError(ERROR_CODES.INVALID_DEVICE_ID, 'X-Device-Id must be a UUID');
  }
  return header.toLowerCase();
}

/** Route-handler parameter: the request's device ID (or undefined). */
export const DeviceId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined =>
    context.switchToHttp().getRequest<FastifyRequest>().deviceId,
);
