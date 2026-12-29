import { Module } from '@nestjs/common';

import { QueueModule } from '../../../infra/queue/queue.module.js';

import { NotificationService } from './notification.service.js';
import { PushTokensService } from './push-tokens.service.js';

/** What the API and the worker both need. */
@Module({
  imports: [QueueModule],
  providers: [NotificationService, PushTokensService],
  exports: [NotificationService, PushTokensService],
})
export class NotificationsCoreModule {}
