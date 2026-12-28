import { describe, expect, it } from 'vitest';

import { AggregatorSmsProvider } from './aggregator.provider.js';
import { normaliseDeliveryStatus } from './delivery-status.js';
import { HormuudSmsProvider } from './hormuud.provider.js';
import { TelesomSmsProvider } from './telesom.provider.js';

import type { FetchLike } from './http.js';

const TO = '+252612345678';
const META = { purpose: 'otp', reference: 'otp-1', operator: 'hormuud' } as const;
const CREDS = {
  url: 'https://sms.example/send',
  username: 'user',
  password: 'pass',
  senderId: 'Celis',
};

function recordingFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl: FetchLike = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );
  };
  return { fetchImpl, calls };
}

function bodyText(init: RequestInit | undefined): string {
  return typeof init?.body === 'string' ? init.body : '';
}

function header(init: RequestInit | undefined, name: string): string | undefined {
  return (init?.headers as Record<string, string> | undefined)?.[name];
}

describe('HormuudSmsProvider', () => {
  it('POSTs JSON with Basic auth and returns the message ID', async () => {
    const { fetchImpl, calls } = recordingFetch(200, {
      ResponseCode: '200',
      Data: { MessageID: 'h-123' },
    });
    const provider = new HormuudSmsProvider(CREDS, fetchImpl);
    await expect(provider.send(TO, 'hello', META)).resolves.toEqual({
      providerMessageId: 'h-123',
      status: 'accepted',
    });
    const [call] = calls;
    expect(call?.url).toBe(CREDS.url);
    expect(header(call?.init, 'authorization')).toBe(
      `Basic ${Buffer.from('user:pass').toString('base64')}`,
    );
    expect(JSON.parse(bodyText(call?.init))).toEqual({
      mobile: '252612345678',
      message: 'hello',
      senderid: 'Celis',
      refid: 'otp-1',
    });
  });

  it('fails on HTTP errors without echoing the response body', async () => {
    const { fetchImpl } = recordingFetch(500, `bad request for ${TO}: hello`);
    const provider = new HormuudSmsProvider(CREDS, fetchImpl);
    const error = (await provider.send(TO, 'hello', META).catch((e: unknown) => e)) as Error;
    expect(error.message).toBe('hormuud: HTTP 500');
  });

  it('fails on a non-200 ResponseCode or a missing message ID', async () => {
    const rejected = new HormuudSmsProvider(
      CREDS,
      recordingFetch(200, { ResponseCode: '201' }).fetchImpl,
    );
    await expect(rejected.send(TO, 'x', META)).rejects.toThrow('ResponseCode 201');
    const empty = new HormuudSmsProvider(CREDS, recordingFetch(200, {}).fetchImpl);
    await expect(empty.send(TO, 'x', META)).rejects.toThrow('no message ID');
  });

  it('parses delivery reports', () => {
    const provider = new HormuudSmsProvider(CREDS, recordingFetch(200, {}).fetchImpl);
    expect(provider.parseDeliveryReport({ MessageID: 'h-1', Status: 'DELIVRD' })).toEqual([
      { providerMessageId: 'h-1', status: 'delivered' },
    ]);
    expect(
      provider.parseDeliveryReport([{ MessageID: 'h-2', Status: 'Failed', ErrorCode: '34' }]),
    ).toEqual([{ providerMessageId: 'h-2', status: 'failed', error: '34' }]);
    expect(provider.parseDeliveryReport('junk')).toEqual([]);
  });
});

describe('TelesomSmsProvider', () => {
  it('POSTs JSON with Basic auth', async () => {
    const { fetchImpl, calls } = recordingFetch(200, { messageId: 't-9', status: 'queued' });
    const provider = new TelesomSmsProvider(CREDS, fetchImpl);
    await expect(provider.send('+252631234567', 'hi', META)).resolves.toEqual({
      providerMessageId: 't-9',
      status: 'sent',
    });
    expect(JSON.parse(bodyText(calls[0]?.init))).toEqual({
      to: '252631234567',
      from: 'Celis',
      text: 'hi',
      reference: 'otp-1',
    });
  });

  it('treats a failed status in a 200 response as a failure, so the router falls back', async () => {
    const { fetchImpl } = recordingFetch(200, { messageId: 't-9', status: 'failed' });
    const provider = new TelesomSmsProvider(CREDS, fetchImpl);
    await expect(provider.send('+252631234567', 'hi', META)).rejects.toThrow('rejected');
  });

  it('parses delivery reports', () => {
    const provider = new TelesomSmsProvider(CREDS, recordingFetch(200, {}).fetchImpl);
    expect(provider.parseDeliveryReport({ messageId: 't-9', status: 'delivered' })).toEqual([
      { providerMessageId: 't-9', status: 'delivered' },
    ]);
  });
});

describe('AggregatorSmsProvider', () => {
  const base = { url: 'https://agg.example/', username: 'AC123', apiKey: 'key', sender: 'Celis' };

  it('sends Infobip-shaped requests', async () => {
    const { fetchImpl, calls } = recordingFetch(200, {
      messages: [{ messageId: 'ib-1', status: { groupName: 'PENDING' } }],
    });
    const provider = new AggregatorSmsProvider({ ...base, flavor: 'infobip' }, fetchImpl);
    await expect(provider.send(TO, 'hi', META)).resolves.toEqual({
      providerMessageId: 'ib-1',
      status: 'accepted',
    });
    expect(calls[0]?.url).toBe('https://agg.example/sms/2/text/advanced');
    expect(header(calls[0]?.init, 'authorization')).toBe('App key');
    expect(JSON.parse(bodyText(calls[0]?.init))).toEqual({
      messages: [
        { destinations: [{ to: '252612345678', messageId: 'otp-1' }], from: 'Celis', text: 'hi' },
      ],
    });
  });

  it.each(['REJECTED', 'UNDELIVERABLE'])('treats Infobip %s as a failure', async (groupName) => {
    const { fetchImpl } = recordingFetch(200, {
      messages: [{ messageId: 'ib-1', status: { groupName } }],
    });
    const provider = new AggregatorSmsProvider({ ...base, flavor: 'infobip' }, fetchImpl);
    await expect(provider.send(TO, 'hi', META)).rejects.toThrow('rejected');
  });

  it('sends Twilio-shaped requests', async () => {
    const { fetchImpl, calls } = recordingFetch(201, { sid: 'SM1', status: 'queued' });
    const provider = new AggregatorSmsProvider({ ...base, flavor: 'twilio' }, fetchImpl);
    await expect(provider.send(TO, 'hi', META)).resolves.toEqual({
      providerMessageId: 'SM1',
      status: 'sent',
    });
    expect(calls[0]?.url).toBe('https://agg.example/2010-04-01/Accounts/AC123/Messages.json');
    expect(header(calls[0]?.init, 'authorization')).toBe(
      `Basic ${Buffer.from('AC123:key').toString('base64')}`,
    );
    expect(bodyText(calls[0]?.init)).toBe('To=%2B252612345678&From=Celis&Body=hi');
  });

  it('parses Infobip and Twilio delivery reports', () => {
    const provider = new AggregatorSmsProvider(
      { ...base, flavor: 'infobip' },
      recordingFetch(200, {}).fetchImpl,
    );
    expect(
      provider.parseDeliveryReport({
        results: [
          { messageId: 'ib-1', status: { groupName: 'DELIVERED' } },
          {
            messageId: 'ib-2',
            status: { groupName: 'UNDELIVERABLE' },
            error: { name: 'EC_ABSENT' },
          },
        ],
      }),
    ).toEqual([
      { providerMessageId: 'ib-1', status: 'delivered' },
      { providerMessageId: 'ib-2', status: 'failed', error: 'EC_ABSENT' },
    ]);
    expect(provider.parseDeliveryReport({ MessageSid: 'SM1', MessageStatus: 'delivered' })).toEqual(
      [{ providerMessageId: 'SM1', status: 'delivered' }],
    );
  });
});

describe('normaliseDeliveryStatus', () => {
  it.each([
    ['DELIVRD', 'delivered'],
    ['Delivered', 'delivered'],
    ['UNDELIV', 'failed'],
    ['EXPIRED', 'failed'],
    ['enroute', 'sent'],
    ['queued', 'sent'],
  ] as const)('%s → %s', (raw, expected) => {
    expect(normaliseDeliveryStatus(raw)).toBe(expected);
  });

  it('returns undefined for unknown or missing states', () => {
    expect(normaliseDeliveryStatus('mystery')).toBeUndefined();
    expect(normaliseDeliveryStatus(undefined)).toBeUndefined();
  });
});
