import { Module } from '@nestjs/common';

import { NotificationsCoreModule } from './core/notifications-core.module.js';
import { InboxService } from './inbox.service.js';
import { NotificationsController } from './notifications.controller.js';

/** The API's part. Delivery runs in the worker: delivery/notifications-worker.module.ts. */
@Module({
  imports: [NotificationsCoreModule],
  controllers: [NotificationsController],
  providers: [InboxService],
  exports: [NotificationsCoreModule],
})
export class NotificationsModule {}
