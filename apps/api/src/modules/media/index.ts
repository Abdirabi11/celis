// Public API of the media module. Other modules import ONLY from this file
// (enforced by the celis/module-boundaries ESLint rule).
export { MediaModule } from './media.module.js';
export { MediaService } from './media.service.js';
export {
  originalKey,
  publicVariants,
  StoredVariantsSchema,
  variantKey,
  variantPrefix,
} from './media-keys.js';
export type { StoredVariants } from './media-keys.js';
export { MEDIA_JOBS, mediaProcessJobOptions } from './media.jobs.js';
export type { MediaProcessJob, MediaPurgeJob } from './media.jobs.js';
export {
  hammingDistance,
  hashBands,
  hashProbes,
  isMeaningfulHash,
  SAME_PHOTO_MAX_DISTANCE,
} from './image-hash.js';
