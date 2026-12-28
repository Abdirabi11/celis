import { Catch, Logger } from '@nestjs/common';

import { resolveError } from './error-response.js';

import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Catches everything thrown in the HTTP pipeline (guards, pipes, handlers, 404s)
 * and replies with `{ error: { code, message, details?, requestId } }`.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const resolved = resolveError(exception, request.id);

    if (resolved.isServerError) {
      this.logger.error(
        { err: exception, requestId: request.id },
        'Unhandled error while processing request',
      );
    }

    if (reply.sent) return;
    void reply.status(resolved.status).headers(resolved.headers).send(resolved.body);
  }
}
