import { randomUUID } from 'node:crypto';

import type { DeliveryReport, OtpProvider, SmsMeta, SmsSendResult } from '../sms-provider.js';

export interface ConsoleSms {
  to: string;
  message: string;
  meta: Omit<SmsMeta, 'signal'>;
  providerMessageId: string;
  sentAt: Date;
}

const OUTBOX_LIMIT = 200;

/**
 * Development/test "SMS": keeps messages in memory (tests read the code from
 * `outbox`) and, in development, prints them to stderr so you can sign in
 * locally. This is the only place an OTP code is ever printed; it bypasses the
 * application logger on purpose. Refuses to exist in production.
 */
export class ConsoleSmsProvider implements OtpProvider {
  readonly name = 'console' as const;
  private readonly sent: ConsoleSms[] = [];

  constructor(
    nodeEnv: string,
    private readonly print: ((line: string) => void) | null = nodeEnv === 'development'
      ? (line) => process.stderr.write(`${line}\n`)
      : null,
  ) {
    if (nodeEnv === 'production') {
      throw new Error('ConsoleSmsProvider must not be used in production');
    }
  }

  send(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult> {
    const providerMessageId = `console-${randomUUID()}`;
    const { signal: _signal, ...rest } = meta;
    this.sent.push({ to, message, meta: rest, providerMessageId, sentAt: new Date() });
    if (this.sent.length > OUTBOX_LIMIT) this.sent.shift();
    this.print?.(`[sms:console] to ${to}: ${message}`);
    return Promise.resolve({ providerMessageId, status: 'delivered' });
  }

  parseDeliveryReport(): DeliveryReport[] {
    return [];
  }

  /** Messages sent so far, oldest first. */
  get outbox(): readonly ConsoleSms[] {
    return this.sent;
  }

  /** The most recent message to `to`, if any. */
  lastTo(to: string): ConsoleSms | undefined {
    return this.sent.findLast((sms) => sms.to === to);
  }

  clear(): void {
    this.sent.length = 0;
  }
}
