import { SmsSendError } from '../sms-provider.js';

import { normaliseDeliveryStatus, reportItems } from './delivery-status.js';
import { basicAuth, msisdn, pickString, postForJson } from './http.js';

import type { SmsProviderCredentials } from '../../../../config/env.js';
import type { DeliveryReport, OtpProvider, SmsMeta, SmsSendResult } from '../sms-provider.js';
import type { FetchLike } from './http.js';

/**
 * Hormuud Telecom SMS API (south-central Somalia; blueprint §2.5).
 * REST, HTTP Basic auth, JSON body. HORMUUD_SMS_URL is the full send endpoint.
 *
 * TODO(verify): field names follow the Hormuud business API documentation
 * (business.hormuud.com/Documentation.pdf) as summarised in the blueprint;
 * confirm `mobile/message/senderid/refid` and the `Data.MessageID` response
 * field against the contract you sign, and adjust here only.
 */
export class HormuudSmsProvider implements OtpProvider {
  readonly name = 'hormuud' as const;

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
        mobile: msisdn(to),
        message,
        senderid: this.credentials.senderId,
        refid: meta.reference,
      }),
      signal: meta.signal,
      fetch: this.fetchImpl,
    });
    const responseCode = pickString(body, 'ResponseCode');
    if (responseCode !== undefined && responseCode !== '200') {
      throw new SmsSendError(this.name, `rejected (ResponseCode ${responseCode})`);
    }
    const providerMessageId =
      pickString(body, 'Data', 'MessageID') ??
      pickString(body, 'MessageID') ??
      pickString(body, 'messageId');
    if (!providerMessageId) throw new SmsSendError(this.name, 'response had no message ID');
    return { providerMessageId, status: 'accepted' };
  }

  parseDeliveryReport(payload: unknown): DeliveryReport[] {
    return reportItems(payload).flatMap((item) => {
      const providerMessageId = pickString(item, 'MessageID') ?? pickString(item, 'messageId');
      const status = normaliseDeliveryStatus(
        pickString(item, 'Status') ?? pickString(item, 'status'),
      );
      if (!providerMessageId || !status) return [];
      const error = pickString(item, 'ErrorCode') ?? pickString(item, 'Description');
      return [{ providerMessageId, status, ...(status === 'failed' && error ? { error } : {}) }];
    });
  }
}
