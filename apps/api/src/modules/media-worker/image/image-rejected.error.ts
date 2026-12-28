import type { MediaRejectionReason } from '@celis/contracts';

/** The file itself is the problem, so retrying cannot help. Any other error is retried. */
export class ImageRejectedError extends Error {
  constructor(
    readonly reason: MediaRejectionReason,
    options?: ErrorOptions,
  ) {
    super(`Image rejected: ${reason}`, options);
    this.name = 'ImageRejectedError';
  }
}
