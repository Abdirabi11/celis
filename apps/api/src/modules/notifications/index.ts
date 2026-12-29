// Public API of the notifications module. Other modules import ONLY from this file
// (enforced by the celis/module-boundaries ESLint rule).
export { NotificationService } from './core/notification.service.js';
export type { SendOptions } from './core/notification.service.js';
export { NotificationDeliveryService } from './delivery/notification-delivery.service.js';
export { NotificationsWorkerModule } from './delivery/notifications-worker.module.js';
export { NotificationsModule } from './notifications.module.js';
