import { Module } from '@nestjs/common';

import { QueueModule } from '../../infra/queue/queue.module.js';

import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

/** Uploads (blueprint §3.4 steps 2–4). Image processing runs in the worker: see ../media-worker. */
@Module({
  imports: [QueueModule],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
