import type { Operator } from '@celis/contracts';

export const SMS_PROVIDER_NAMES = ['hormuud', 'telesom', 'aggregator', 'console'] as const;
export type SmsProviderName = (typeof SMS_PROVIDER_NAMES)[number];

/** Delivery states, normalised across providers. */
export type SmsDeliveryStatus = 'accepted' | 'sent' | 'delivered' | 'failed';

export interface SmsMeta {
  /** Why the SMS is sent; providers may use separate sender IDs or templates per purpose. */
  purpose: 'otp' | 'transactional';
  /** Our reference (otp_requests.id or notifications.id); sent to providers that echo it in delivery reports. */
  reference: string;
  /** Destination operator, as detected by parsePhone. */
  operator: Operator | 'international';
  /** Aborted by the router when the provider timeout elapses. */
  signal?: AbortSignal;
}

export interface SmsSendResult {
  providerMessageId: string;
  status: SmsDeliveryStatus;
}

export interface DeliveryReport {
  providerMessageId: string;
  status: SmsDeliveryStatus;
  /** Provider error code/description, if it failed. Never contains the message text. */
  error?: string;
}

/**
 * One SMS channel. Implementations must never put the message text or the
 * recipient number into thrown errors or logs: the text contains the OTP.
 */
export interface OtpProvider {
  readonly name: SmsProviderName;
  send(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult>;
  /**
   * Delivery-report hook: turns a provider webhook payload into reports.
   * Returns [] for payloads it does not recognise.
   */
  parseDeliveryReport(payload: unknown): DeliveryReport[];
}

/** A send failed. `message` is safe to log (no number, no text). */
export class SmsSendError extends Error {
  constructor(
    readonly provider: SmsProviderName,
    message: string,
    options?: { cause?: unknown; httpStatus?: number },
  ) {
    super(`${provider}: ${message}`, { cause: options?.cause });
    this.name = 'SmsSendError';
    this.httpStatus = options?.httpStatus;
  }

  readonly httpStatus: number | undefined;
}
