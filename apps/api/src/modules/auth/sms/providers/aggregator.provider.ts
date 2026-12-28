import { SmsSendError } from '../sms-provider.js';

import { normaliseDeliveryStatus, reportItems } from './delivery-status.js';
import { basicAuth, msisdn, pick, pickString, postForJson } from './http.js';

import type { SmsConfig } from '../../../../config/env.js';
import type { DeliveryReport, OtpProvider, SmsMeta, SmsSendResult } from '../sms-provider.js';
import type { FetchLike } from './http.js';

type AggregatorConfig = NonNullable<SmsConfig['aggregator']>;

/**
 * International aggregator fallback (blueprint §2.5): reaches every network,
 * at a higher price. Two request shapes:
 * - infobip: POST {url}/sms/2/text/advanced, `Authorization: App <key>`, JSON.
 * - twilio:  POST {url}/2010-04-01/Accounts/{sid}/Messages.json, Basic sid:token, form body.
 * SMS_AGGREGATOR_URL is the API base URL (e.g. https://xxxx.api.infobip.com, https://api.twilio.com).
 */
export class AggregatorSmsProvider implements OtpProvider {
  readonly name = 'aggregator' as const;

  constructor(
    private readonly config: AggregatorConfig,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async send(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult> {
    return this.config.flavor === 'twilio'
      ? this.sendTwilio(to, message, meta)
      : this.sendInfobip(to, message, meta);
  }

  private async sendInfobip(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult> {
    const body = await postForJson({
      provider: this.name,
      url: `${this.base()}/sms/2/text/advanced`,
      headers: {
        authorization: `App ${this.config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            destinations: [{ to: msisdn(to), messageId: meta.reference }],
            from: this.config.sender,
            text: message,
          },
        ],
      }),
      signal: meta.signal,
      fetch: this.fetchImpl,
    });
    const first = pick(body, 'messages', '0');
    const providerMessageId = pickString(first, 'messageId');
    if (!providerMessageId) throw new SmsSendError(this.name, 'response had no message ID');
    // REJECTED, UNDELIVERABLE and EXPIRED all mean "not sent": let the router fall back.
    const status = normaliseDeliveryStatus(pickString(first, 'status', 'groupName'));
    if (status === 'failed') throw new SmsSendError(this.name, 'rejected');
    return { providerMessageId, status: 'accepted' };
  }

  private async sendTwilio(to: string, message: string, meta: SmsMeta): Promise<SmsSendResult> {
    const accountSid = this.config.username ?? '';
    const body = await postForJson({
      provider: this.name,
      url: `${this.base()}/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      headers: {
        authorization: basicAuth(accountSid, this.config.apiKey),
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: this.config.sender, Body: message }).toString(),
      signal: meta.signal,
      fetch: this.fetchImpl,
    });
    const providerMessageId = pickString(body, 'sid');
    if (!providerMessageId) throw new SmsSendError(this.name, 'response had no message ID');
    const status = normaliseDeliveryStatus(pickString(body, 'status')) ?? 'accepted';
    if (status === 'failed') throw new SmsSendError(this.name, 'rejected');
    return { providerMessageId, status };
  }

  parseDeliveryReport(payload: unknown): DeliveryReport[] {
    return reportItems(payload).flatMap((item) => {
      // Infobip: { messageId, status: { groupName } }; Twilio: { MessageSid, MessageStatus }.
      const providerMessageId = pickString(item, 'messageId') ?? pickString(item, 'MessageSid');
      const status = normaliseDeliveryStatus(
        pickString(item, 'status', 'groupName') ?? pickString(item, 'MessageStatus'),
      );
      if (!providerMessageId || !status) return [];
      const error = pickString(item, 'error', 'name') ?? pickString(item, 'ErrorCode');
      return [{ providerMessageId, status, ...(status === 'failed' && error ? { error } : {}) }];
    });
  }

  private base(): string {
    return this.config.url.replace(/\/+$/, '');
  }
}
