import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { DeviceIdGuard } from './device-id.guard.js';
import { parseDeviceId, RequireDeviceId } from './request-context.js';

import type { AppError } from '../errors/app-error.js';
import type { ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

const UUID = '0193B3C4-5E6F-7A8B-9C0D-1E2F3A4B5C6D';

function httpContext(
  headers: Record<string, string | string[]>,
  requireDeviceId = false,
): {
  context: ExecutionContext;
  request: Partial<FastifyRequest>;
} {
  const request: Partial<FastifyRequest> = { headers };
  const handler = (): void => undefined;
  if (requireDeviceId) RequireDeviceId()(handler, 'handler', { value: handler });
  const context = {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

const guard = new DeviceIdGuard(new Reflector());

describe('parseDeviceId', () => {
  it('returns undefined when the header is absent or empty', () => {
    expect(parseDeviceId(undefined)).toBeUndefined();
    expect(parseDeviceId('')).toBeUndefined();
  });

  it('lower-cases a valid UUID', () => {
    expect(parseDeviceId(UUID)).toBe(UUID.toLowerCase());
  });

  it.each([['not-a-uuid'], [[UUID, UUID]]])('rejects %j with INVALID_DEVICE_ID', (header) => {
    expect(() => parseDeviceId(header)).toThrow(
      expect.objectContaining({ code: 'INVALID_DEVICE_ID', status: 400 }) as AppError,
    );
  });
});

describe('DeviceIdGuard', () => {
  it('attaches the device ID to the request', () => {
    const { context, request } = httpContext({ 'x-device-id': UUID });
    expect(guard.canActivate(context)).toBe(true);
    expect(request.deviceId).toBe(UUID.toLowerCase());
  });

  it('rejects a route marked @RequireDeviceId() when the header is missing', () => {
    expect(() => guard.canActivate(httpContext({}, true).context)).toThrow(
      expect.objectContaining({ code: 'DEVICE_ID_REQUIRED', status: 400 }) as AppError,
    );
    expect(guard.canActivate(httpContext({ 'x-device-id': UUID }, true).context)).toBe(true);
    expect(guard.canActivate(httpContext({}).context)).toBe(true);
  });

  it('ignores non-HTTP contexts', () => {
    const context = { getType: () => 'rpc' } as unknown as ExecutionContext;
    expect(guard.canActivate(context)).toBe(true);
  });
});
