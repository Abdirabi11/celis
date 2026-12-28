import { HttpException } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { ErrorResponse } from '@celis/contracts';

import { AppError, codeForStatus } from './app-error.js';

export interface ResolvedError {
  status: number;
  body: ErrorResponse;
  headers: Record<string, string>;
  /** True for 5xx: log with stack trace. */
  isServerError: boolean;
}

/** Errors raised by Fastify itself (body parsing, limits) carry a numeric statusCode. */
interface FastifyLikeError {
  statusCode: number;
  code?: string;
  message: string;
}

function isFastifyLikeError(value: unknown): value is FastifyLikeError {
  return (
    value instanceof Error && typeof (value as Partial<FastifyLikeError>).statusCode === 'number'
  );
}

const FASTIFY_MESSAGES: Record<string, string> = {
  FST_ERR_CTP_BODY_TOO_LARGE: 'Request body is too large',
  FST_ERR_CTP_INVALID_MEDIA_TYPE: 'Unsupported Content-Type',
  FST_ERR_CTP_EMPTY_JSON_BODY:
    'Request body must not be empty when Content-Type is application/json',
  FST_ERR_CTP_INVALID_JSON_BODY: 'Malformed JSON body',
};

const DEFAULT_MESSAGES: Record<number, string> = {
  400: 'Bad request',
  401: 'Authentication required',
  403: 'Forbidden',
  404: 'Not found',
  405: 'Method not allowed',
  409: 'Conflict',
  413: 'Request body is too large',
  415: 'Unsupported Content-Type',
  429: 'Too many requests',
  503: 'Service unavailable',
};

function messageFromHttpException(exception: HttpException, status: number): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') return message;
  return DEFAULT_MESSAGES[status] ?? exception.message;
}

/**
 * Turns anything thrown during a request into the API error envelope.
 * Internal details of unexpected errors are never sent to the client.
 */
export function resolveError(thrown: unknown, requestId: string): ResolvedError {
  // Nest's Fastify adapter wraps Fastify's own 4xx errors (body parsing, limits)
  // in an HttpException; the original, with its stable FST_* code, is the cause.
  const exception =
    thrown instanceof HttpException && isFastifyLikeError(thrown.cause) ? thrown.cause : thrown;

  if (exception instanceof AppError) {
    return build(exception.status, exception.code, exception.message, requestId, {
      details: exception.details,
      headers: exception.headers,
    });
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const code = codeForStatus(status);
    const message =
      status >= 500 ? 'Internal server error' : messageFromHttpException(exception, status);
    return build(status, code, message, requestId);
  }

  if (isFastifyLikeError(exception) && exception.statusCode >= 400 && exception.statusCode < 500) {
    const status = exception.statusCode;
    const message =
      (exception.code ? FASTIFY_MESSAGES[exception.code] : undefined) ??
      (exception instanceof SyntaxError ? 'Malformed JSON body' : undefined) ??
      DEFAULT_MESSAGES[status] ??
      'Bad request';
    return build(status, codeForStatus(status), message, requestId);
  }

  return build(500, ERROR_CODES.INTERNAL_ERROR, 'Internal server error', requestId);
}

function build(
  status: number,
  code: ErrorResponse['error']['code'],
  message: string,
  requestId: string,
  extra: { details?: unknown; headers?: Record<string, string> } = {},
): ResolvedError {
  const error: ErrorResponse['error'] = { code, message, requestId };
  if (extra.details !== undefined) error.details = extra.details;
  return { status, body: { error }, headers: extra.headers ?? {}, isServerError: status >= 500 };
}
