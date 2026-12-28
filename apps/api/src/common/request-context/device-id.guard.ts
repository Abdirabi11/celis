import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { DEVICE_ID_HEADER, ERROR_CODES } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { parseDeviceId, REQUIRE_DEVICE_ID_METADATA } from './request-context.js';

import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

/**
 * Global guard, registered before the rate-limit guard: reads X-Device-Id and
 * attaches it to the request so guards and handlers can use `request.deviceId`.
 */
@Injectable()
export class DeviceIdGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    request.deviceId = parseDeviceId(request.headers[DEVICE_ID_HEADER]);
    const required = this.reflector.getAllAndOverride<boolean | undefined>(
      REQUIRE_DEVICE_ID_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (required && !request.deviceId) {
      throw new AppError(ERROR_CODES.DEVICE_ID_REQUIRED, 'X-Device-Id header is required');
    }
    return true;
  }
}
