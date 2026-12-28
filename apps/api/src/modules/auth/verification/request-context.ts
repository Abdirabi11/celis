import type { RequestContext } from './verification.js';
import type { FastifyRequest } from 'fastify';

export function requestContext(request: FastifyRequest): RequestContext {
  return { deviceId: request.deviceId, ip: request.ip };
}
