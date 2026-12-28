// Public API of the media-worker module: only the worker process (src/worker.module.ts)
// and tests import it. Never import it from the API: it loads Sharp.
export {
  ORIGINAL_RETENTION_MS,
  ORPHAN_AFTER_MS,
  MediaCleanupService,
} from './media-cleanup.service.js';
export { MediaProcessingService } from './media-processing.service.js';
export { MediaWorkerModule } from './media-worker.module.js';
export { ImageSafetyProvider } from './safety/image-safety.provider.js';
export type { ImageSafetyResult } from './safety/image-safety.provider.js';
