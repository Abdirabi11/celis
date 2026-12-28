import { Module } from '@nestjs/common';
import sharp from 'sharp';

import { APP_CONFIG } from '../../config/config.module.js';
import { QueueModule } from '../../infra/queue/queue.module.js';

import { MediaCleanupService } from './media-cleanup.service.js';
import { MediaProcessingService } from './media-processing.service.js';
import { MediaProcessor } from './media.processor.js';
import { HttpImageSafetyProvider } from './safety/http-image-safety.provider.js';
import { ImageSafetyProvider, NoopImageSafetyProvider } from './safety/image-safety.provider.js';

import type { AppConfig } from '../../config/env.js';

// Every image is seen once, so caching decoded pixels only costs memory.
sharp.cache(false);

/** Image processing (blueprint §3.4 steps 5–9). Imported by the worker process only. */
@Module({
  imports: [QueueModule],
  providers: [
    MediaProcessor,
    MediaProcessingService,
    MediaCleanupService,
    {
      provide: ImageSafetyProvider,
      inject: [APP_CONFIG],
      useFactory: ({ media }: AppConfig): ImageSafetyProvider =>
        media.safety.http
          ? new HttpImageSafetyProvider(media.safety.http)
          : new NoopImageSafetyProvider(),
    },
  ],
})
export class MediaWorkerModule {}
