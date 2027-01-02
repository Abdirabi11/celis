/** An error answer to one of our requests, by the code of the API. */
export class PostError extends Error {
  constructor(
    readonly code: string,
    /** How long to wait before the next try, when the API says so. */
    readonly retryAfterSec?: number,
    /** What exactly was wrong. Only some requests tell. */
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'PostError';
  }
}

/** The storage did not take a photo. */
export class UploadError extends Error {
  /** null: there was no answer. */
  constructor(readonly status: number | null) {
    super(`Upload failed: ${String(status)}`);
    this.name = 'UploadError';
  }
}

/** No photo, damaged, or of a kind that this device does not know. */
export class UnreadablePhotoError extends Error {
  constructor(cause?: unknown) {
    super('This file cannot be read as a photo', { cause });
    this.name = 'UnreadablePhotoError';
  }
}

/** The file is not on this device any more. */
export class LostPhotoError extends Error {
  constructor() {
    super('The photo is gone');
    this.name = 'LostPhotoError';
  }
}

const NO_ANSWER = new Set(['SERVICE_UNAVAILABLE', 'INTERNAL_ERROR', 'IDEMPOTENCY_IN_PROGRESS']);
/** Nothing is wrong with the request: the same one may work later. */
export const isTemporary = (error: unknown): boolean =>
  (error instanceof PostError && NO_ANSWER.has(error.code)) ||
  (error instanceof UploadError && (error.status === null || error.status >= 500));
