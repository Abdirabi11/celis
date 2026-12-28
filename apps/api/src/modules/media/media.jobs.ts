/** Jobs on the `media` queue. Producers are in the API; the processor runs in the worker process. */
export const MEDIA_JOBS = {
  /** Validate one upload and create its variants. */
  process: 'media.process',
  /** Delete the files of one user's deleted media now, instead of at the next sweep. */
  purge: 'media.purge',
  /** Hourly: orphaned uploads, old originals, deleted media, stuck jobs. */
  cleanup: 'media.cleanup',
} as const;

export interface MediaProcessJob {
  mediaId: string;
}

export interface MediaPurgeJob {
  /** Purge every media row of this owner that has deleted_at set. */
  ownerId: string;
}

/**
 * One job per upload, however often it is queued. Finished and failed jobs are
 * removed, because BullMQ ignores a new job whose ID still exists.
 */
export function mediaProcessJobOptions(mediaId: string) {
  return {
    jobId: `process-${mediaId}`,
    attempts: 5,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: true,
    removeOnFail: true,
  };
}
