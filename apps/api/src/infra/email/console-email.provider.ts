import { randomUUID } from 'node:crypto';

import { EmailProvider } from './email-provider.js';

import type { EmailMessage } from './email-provider.js';

const OUTBOX_LIMIT = 200;

/**
 * Development/test email: keeps messages in memory and, in development, prints
 * the text version to stderr (bypassing the logger on purpose, like the console
 * SMS provider). Refuses to exist in production.
 */
export class ConsoleEmailProvider extends EmailProvider {
  readonly name = 'console' as const;
  private readonly sent: EmailMessage[] = [];

  constructor(
    nodeEnv: string,
    private readonly print: ((line: string) => void) | null = nodeEnv === 'development'
      ? (line) => process.stderr.write(`${line}\n`)
      : null,
  ) {
    super();
    if (nodeEnv === 'production') {
      throw new Error('ConsoleEmailProvider must not be used in production');
    }
  }

  send(message: EmailMessage): Promise<{ providerMessageId: string }> {
    this.sent.push(message);
    if (this.sent.length > OUTBOX_LIMIT) this.sent.shift();
    this.print?.(`[email:console] to ${message.to}: ${message.subject}\n${message.text}`);
    return Promise.resolve({ providerMessageId: `console-${randomUUID()}` });
  }

  /** The most recent message to `to`, if any. */
  lastTo(to: string): EmailMessage | undefined {
    return this.sent.findLast((email) => email.to === to);
  }
}
