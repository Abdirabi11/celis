import type { EmailContent } from '@celis/i18n';

export type EmailProviderName = 'resend' | 'console';

export interface EmailMessage extends EmailContent {
  to: string;
  /** Our reference, unique per email; providers use it to drop duplicates. */
  reference: string;
}

/**
 * Sends one email. Injected by class so tests and other modules (notifications)
 * share it. Implementations must never put the recipient or the content into
 * thrown errors or logs: the content holds a sign-in link.
 */
export abstract class EmailProvider {
  abstract readonly name: EmailProviderName;
  abstract send(message: EmailMessage): Promise<{ providerMessageId: string }>;
}

/** A send failed. `message` is safe to log. */
export class EmailSendError extends Error {
  constructor(provider: string, message: string) {
    super(`${provider}: ${message}`);
    this.name = 'EmailSendError';
  }
}
