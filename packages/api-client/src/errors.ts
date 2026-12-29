import type { ErrorCode } from '@celis/contracts';

/** Codes of the API; it can add new ones. `UNKNOWN`: the answer did not come from the API. */
export type ApiErrorCode = ErrorCode | 'UNKNOWN' | (string & {});

/** The API answered with an error. Decide by `code`; `message` is English and may change. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    /** E.g. the list of problems of VALIDATION_FAILED. */
    readonly details: unknown,
    /** Quote it when reporting a problem. */
    readonly requestId: string | undefined,
    /** Seconds until it makes sense to try again. */
    readonly retryAfterSec: number | undefined,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No answer: offline, a broken connection, or too slow. */
export class NetworkError extends Error {
  constructor(
    readonly reason: 'offline' | 'timeout',
    cause?: unknown,
  ) {
    super(reason === 'timeout' ? 'The request took too long' : 'No connection', { cause });
    this.name = 'NetworkError';
  }
}

interface Envelope {
  error?: { code?: unknown; message?: unknown; details?: unknown; requestId?: unknown };
}

export function toApiError(status: number, body: unknown, retryAfter: string | null): ApiError {
  const error = (body as Envelope | null | undefined)?.error;
  const seconds = Number(retryAfter ?? Number.NaN);
  return new ApiError(
    status,
    typeof error?.code === 'string' ? error.code : 'UNKNOWN',
    typeof error?.message === 'string' ? error.message : `HTTP ${String(status)}`,
    error?.details,
    typeof error?.requestId === 'string' ? error.requestId : undefined,
    Number.isFinite(seconds) ? seconds : undefined,
  );
}
