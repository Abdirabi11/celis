import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { ErrorResponseSchema } from '@celis/contracts';

import { AppError, codeForStatus, ERROR_STATUS } from './app-error.js';
import { resolveError } from './error-response.js';

const RID = 'req-123';

function fastifyError(statusCode: number, code: string, message = 'raw fastify message'): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

describe('resolveError', () => {
  it('formats an AppError with details and headers', () => {
    const resolved = resolveError(
      new AppError('RATE_LIMITED', 'Too many requests', {
        details: { bucket: 'otp' },
        headers: { 'Retry-After': '30' },
      }),
      RID,
    );
    expect(resolved).toEqual({
      status: 429,
      body: {
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests',
          details: { bucket: 'otp' },
          requestId: RID,
        },
      },
      headers: { 'Retry-After': '30' },
      isServerError: false,
    });
  });

  it('omits details when there are none', () => {
    const { body } = resolveError(new AppError('NOT_FOUND', 'Listing not found'), RID);
    expect(body.error).not.toHaveProperty('details');
  });

  it('always produces a body that matches the shared ErrorResponse contract', () => {
    const samples: unknown[] = [
      new AppError('VALIDATION_FAILED', 'Invalid', { details: [] }),
      new NotFoundException(),
      fastifyError(413, 'FST_ERR_CTP_BODY_TOO_LARGE'),
      new Error('boom'),
      'a string was thrown',
      undefined,
    ];
    for (const sample of samples) {
      expect(() => ErrorResponseSchema.parse(resolveError(sample, RID).body)).not.toThrow();
    }
  });

  it.each<[HttpException, number, string, string]>([
    [new BadRequestException('Bad thing'), 400, 'BAD_REQUEST', 'Bad thing'],
    [new ForbiddenException(), 403, 'FORBIDDEN', 'Forbidden'],
    [new NotFoundException('Cannot GET /nope'), 404, 'NOT_FOUND', 'Cannot GET /nope'],
    [new HttpException('Teapot', 418), 418, 'BAD_REQUEST', 'Teapot'],
  ])('maps Nest HttpException %#', (exception, status, code, message) => {
    const { status: s, body } = resolveError(exception, RID);
    expect(s).toBe(status);
    expect(body.error).toMatchObject({ code, message, requestId: RID });
  });

  it('never leaks the message of a 5xx HttpException', () => {
    const { status, body } = resolveError(
      new InternalServerErrorException('db password is hunter2'),
      RID,
    );
    expect(status).toBe(500);
    expect(body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: RID,
    });
  });

  it('maps Fastify body errors to friendly messages', () => {
    expect(
      resolveError(fastifyError(413, 'FST_ERR_CTP_BODY_TOO_LARGE'), RID).body.error,
    ).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
    });
    expect(
      resolveError(fastifyError(415, 'FST_ERR_CTP_INVALID_MEDIA_TYPE'), RID).body.error,
    ).toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
    const syntax = Object.assign(new SyntaxError('Unexpected token } in JSON'), {
      statusCode: 400,
    });
    expect(resolveError(syntax, RID).body.error).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Malformed JSON body',
    });
  });

  it('unwraps Fastify errors that Nest wrapped in an HttpException', () => {
    const original = fastifyError(
      400,
      'FST_ERR_CTP_INVALID_JSON_BODY',
      "Body is not valid JSON but content-type is set to 'application/json'",
    );
    const wrapped = new HttpException(original.message, 400, { cause: original });
    expect(resolveError(wrapped, RID).body.error).toEqual({
      code: 'BAD_REQUEST',
      message: 'Malformed JSON body',
      requestId: RID,
    });
  });

  it('hides unexpected errors behind INTERNAL_ERROR', () => {
    const resolved = resolveError(new TypeError('cannot read x of undefined'), RID);
    expect(resolved.status).toBe(500);
    expect(resolved.isServerError).toBe(true);
    expect(resolved.body.error.message).toBe('Internal server error');
  });

  it('treats a 5xx Fastify-like error as internal', () => {
    expect(resolveError(fastifyError(500, 'FST_ERR_X', 'secret'), RID).body.error.message).toBe(
      'Internal server error',
    );
  });
});

const GENERIC_CODES = new Set([
  'BAD_REQUEST',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
]);

describe('error codes', () => {
  it('maps HTTP statuses to stable codes', () => {
    expect(codeForStatus(401)).toBe('UNAUTHENTICATED');
    expect(codeForStatus(405)).toBe('METHOD_NOT_ALLOWED');
    expect(codeForStatus(409)).toBe('CONFLICT');
    expect(codeForStatus(429)).toBe('RATE_LIMITED');
    expect(codeForStatus(503)).toBe('SERVICE_UNAVAILABLE');
    expect(codeForStatus(502)).toBe('INTERNAL_ERROR');
  });

  it('gives every code a matching default status', () => {
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      // Only the generic code of each status must round-trip; specific codes share statuses.
      if (codeForStatus(status) !== code && !GENERIC_CODES.has(code)) continue;
      expect(codeForStatus(status)).toBe(code);
    }
  });
});
