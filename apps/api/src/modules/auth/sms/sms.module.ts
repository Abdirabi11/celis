import { Logger, Module } from '@nestjs/common';

import { APP_CONFIG } from '../../../config/config.module.js';

import { AggregatorSmsProvider } from './providers/aggregator.provider.js';
import { ConsoleSmsProvider } from './providers/console.provider.js';
import { HormuudSmsProvider } from './providers/hormuud.provider.js';
import { TelesomSmsProvider } from './providers/telesom.provider.js';
import { SmsRouter } from './sms-router.js';

import type { AppConfig } from '../../../config/env.js';
import type { OtpProvider } from './sms-provider.js';

/** Builds the router from config: adapters with missing credentials are left out. */
export function createSmsRouter(config: AppConfig, logger = new Logger('Sms')): SmsRouter {
  const { sms } = config;
  const providers: OtpProvider[] = [];
  if (sms.hormuud) providers.push(new HormuudSmsProvider(sms.hormuud));
  if (sms.telesom) providers.push(new TelesomSmsProvider(sms.telesom));
  if (sms.aggregator) providers.push(new AggregatorSmsProvider(sms.aggregator));
  const consoleProvider = sms.consoleEnabled ? new ConsoleSmsProvider(config.env) : undefined;

  const router = new SmsRouter(providers, { timeoutMs: sms.timeoutMs, console: consoleProvider });
  for (const name of sms.incomplete) {
    logger.warn(`SMS provider "${name}" has incomplete credentials and is disabled`);
  }
  if (consoleProvider) {
    logger.warn('Console SMS provider is active: codes are not sent to phones');
  } else if (providers.length === 0) {
    logger.warn('No SMS provider is configured: OTP requests will fail with 503');
  } else {
    logger.log(`SMS providers enabled: ${router.enabledProviders.join(', ')}`);
  }
  return router;
}

@Module({
  providers: [
    {
      provide: SmsRouter,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createSmsRouter(config),
    },
  ],
  exports: [SmsRouter],
})
export class SmsModule {}
