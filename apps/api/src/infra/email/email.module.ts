import { Global, Logger, Module } from '@nestjs/common';

import { APP_CONFIG } from '../../config/config.module.js';

import { ConsoleEmailProvider } from './console-email.provider.js';
import { EmailProvider, EmailSendError } from './email-provider.js';
import { ResendEmailProvider } from './resend-email.provider.js';

import type { AppConfig } from '../../config/env.js';

/** Development without the console provider or Resend: every send fails (503 to the client). */
class DisabledEmailProvider extends EmailProvider {
  readonly name = 'resend' as const;
  send(): Promise<never> {
    return Promise.reject(new EmailSendError(this.name, 'not configured'));
  }
}

export function createEmailProvider(
  config: Pick<AppConfig, 'env' | 'email'>,
  logger = new Logger('Email'),
): EmailProvider {
  const { email } = config;
  if (email.consoleEnabled) {
    logger.warn('Console email provider is active: emails are not delivered');
    return new ConsoleEmailProvider(config.env);
  }
  if (email.resend) return new ResendEmailProvider({ ...email.resend, timeoutMs: email.timeoutMs });
  logger.warn('No email provider is configured: magic links will fail with 503');
  return new DisabledEmailProvider();
}

@Global()
@Module({
  providers: [
    {
      provide: EmailProvider,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createEmailProvider(config),
    },
  ],
  exports: [EmailProvider],
})
export class EmailModule {}
