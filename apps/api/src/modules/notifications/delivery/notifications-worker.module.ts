import { Module } from '@nestjs/common';

import { EmailModule } from '../../../infra/email/email.module.js';
import { PushModule } from '../../../infra/push/push.module.js';
import { SmsModule } from '../../auth/index.js';
import { NotificationsCoreModule } from '../core/notifications-core.module.js';

import { NotificationDeliveryService } from './notification-delivery.service.js';
import { NotificationRelay } from './notification-relay.service.js';
import { NotificationRelayWorker } from './notification-relay.worker.js';
import { NotificationProcessor } from './notification.processor.js';

/** Runs in the worker process only (src/worker.module.ts), not in the API. */
@Module({
  imports: [NotificationsCoreModule, SmsModule, EmailModule, PushModule],
  providers: [
    NotificationRelay,
    NotificationRelayWorker,
    NotificationDeliveryService,
    NotificationProcessor,
  ],
})
export class NotificationsWorkerModule {}
