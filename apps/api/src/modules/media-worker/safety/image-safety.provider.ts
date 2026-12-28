export interface ImageSafetyResult {
  /** 0 (safe) to 1 (certainly not). null: not checked. */
  score: number | null;
  labels: { name: string; score: number }[];
}

/**
 * Classifies one image (blueprint §3.4 step 6). Throw when the check could not
 * be made: the job is retried, and the photo stays unpublished until it was checked.
 */
export abstract class ImageSafetyProvider {
  abstract readonly name: string;
  /** @param image JPEG without metadata. */
  abstract classify(image: Buffer): Promise<ImageSafetyResult>;
}

/** Checks nothing. Photos are published unchecked. */
export class NoopImageSafetyProvider extends ImageSafetyProvider {
  readonly name = 'noop';
  classify(): Promise<ImageSafetyResult> {
    return Promise.resolve({ score: null, labels: [] });
  }
}
