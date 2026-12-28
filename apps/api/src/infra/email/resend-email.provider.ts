import { EmailProvider, EmailSendError } from './email-provider.js';

import type { EmailMessage } from './email-provider.js';

const RESEND_URL = 'https://api.resend.com/emails';

export interface ResendOptions {
  apiKey: string;
  from: string;
  timeoutMs: number;
}

/** Resend REST API (resend.com/docs/api-reference/emails/send-email). Plain fetch, no SDK. */
export class ResendEmailProvider extends EmailProvider {
  readonly name = 'resend' as const;

  constructor(
    private readonly options: ResendOptions,
    private readonly fetchImpl: (url: string, init: RequestInit) => Promise<Response> = fetch,
  ) {
    super();
  }

  async send(message: EmailMessage): Promise<{ providerMessageId: string }> {
    let response: Response;
    let body: unknown;
    try {
      response = await this.fetchImpl(RESEND_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': message.reference,
        },
        body: JSON.stringify({
          from: this.options.from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      body = await response.json().catch(() => undefined);
    } catch (error) {
      // Only the error's class: messages may quote the request.
      const name = error instanceof Error ? error.name : 'unknown error';
      throw new EmailSendError(this.name, `request failed (${name})`);
    }
    // Error bodies can echo the recipient, so only the status is reported.
    if (!response.ok) throw new EmailSendError(this.name, `HTTP ${String(response.status)}`);
    const id = (body as { id?: unknown } | null | undefined)?.id;
    if (typeof id !== 'string') throw new EmailSendError(this.name, 'response had no message ID');
    return { providerMessageId: id };
  }
}
