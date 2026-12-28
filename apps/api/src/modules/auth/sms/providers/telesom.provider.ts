import { SmsSendError } from '../sms-provider.js';

import { normaliseDeliveryStatus, reportItems } from './delivery-status.js';
import { basicAuth, msisdn, pickString, postForJson } from './http.js';

import type { SmsProviderCredentials } from '../../../../config/env.js';
import type { DeliveryReport, OtpProvider, SmsMeta, SmsSendResult } from '../sms-provider.js';
import type { FetchLike } from './http.js';

/**
 * Telesom SMS Gateway API (Somaliland; blueprint §2.5). REST, HTTP Basic auth,
 * JSON body. TELESOM_SMS_URL is the full send endpoint.
 *
 * TODO(verify): Telesom shares its API contract on sign-up
 * (telesom.com/business/sms_gateway_api). The `to/from/text/reference` request
 * and `messageId` response names are placeholders to confirm then.
 */
export class TelesomSmsProvider implements OtpProvider {
  readonly name = 'telesom' as const;

  constructor(
    private readonly credentials: SmsProviderCredentials,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async send(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult> {
    const body = await postForJson({
      provider: this.name,
      url: this.credentials.url,
      headers: {
        authorization: basicAuth(this.credentials.username, this.credentials.password),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        to: msisdn(to),
        from: this.credentials.senderId,
        text: message,
        reference: meta.reference,
      }),
      signal: meta.signal,
      fetch: this.fetchImpl,
    });
    const providerMessageId =
      pickString(body, 'messageId') ?? pickString(body, 'message_id') ?? pickString(body, 'id');
    if (!providerMessageId) throw new SmsSendError(this.name, 'response had no message ID');
    const status = normaliseDeliveryStatus(pickString(body, 'status')) ?? 'accepted';
    if (status === 'failed') throw new SmsSendError(this.name, 'rejected');
    return { providerMessageId, status };
  }

  parseDeliveryReport(payload: unknown): DeliveryReport[] {
    return reportItems(payload).flatMap((item) => {
      const providerMessageId = pickString(item, 'messageId') ?? pickString(item, 'message_id');
      const status = normaliseDeliveryStatus(pickString(item, 'status'));
      if (!providerMessageId || !status) return [];
      const error = pickString(item, 'error');
      return [{ providerMessageId, status, ...(status === 'failed' && error ? { error } : {}) }];
    });
  }
}
