import { Logger, Module } from '@nestjs/common';

import { APP_CONFIG } from '../../config/config.module.js';

import { FcmPushProvider } from './fcm-push.provider.js';
import { DisabledPushProvider, PushProvider } from './push-provider.js';

import type { AppConfig } from '../../config/env.js';

export function createPushProvider(
  { push }: Pick<AppConfig, 'push'>,
  logger = new Logger('Push'),
): PushProvider {
  if (push.fcm) return new FcmPushProvider({ ...push.fcm, timeoutMs: push.timeoutMs });
  logger.warn('FCM_SERVICE_ACCOUNT is not set: push notifications are off');
  return new DisabledPushProvider();
}

@Module({
  providers: [
    {
      provide: PushProvider,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createPushProvider(config),
    },
  ],
  exports: [PushProvider],
})
export class PushModule {}
