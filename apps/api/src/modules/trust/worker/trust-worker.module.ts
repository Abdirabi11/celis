import { Module } from '@nestjs/common';

import { QueueModule } from '../../../infra/queue/queue.module.js';
import { TrustModule } from '../trust.module.js';

import { TrustProcessor } from './trust.processor.js';

/** Runs in the worker process only (src/worker.module.ts), not in the API. */
@Module({ imports: [QueueModule, TrustModule], providers: [TrustProcessor] })
export class TrustWorkerModule {}
