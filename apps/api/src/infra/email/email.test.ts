import { describe, expect, it } from 'vitest';

import { ConsoleEmailProvider } from './console-email.provider.js';
import { createEmailProvider } from './email.module.js';
import { ResendEmailProvider } from './resend-email.provider.js';

const MESSAGE = {
  to: 'ayaan@example.com',
  subject: 'Sign in',
  html: '<p>secret-link</p>',
  text: 'secret-link',
  reference: 'ref-1',
};
const OPTIONS = { apiKey: 're_key', from: 'Celis <login@celis.so>', timeoutMs: 50 };

function provider(respond: (init: RequestInit) => Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  return {
    calls,
    resend: new ResendEmailProvider(OPTIONS, (url, init) => {
      calls.push({ url, init });
      return respond(init);
    }),
  };
}

describe('ResendEmailProvider', () => {
  it('POSTs the email with the API key and an idempotency key', async () => {
    const { resend, calls } = provider(() => Promise.resolve(Response.json({ id: 'em_1' })));
    await expect(resend.send(MESSAGE)).resolves.toEqual({ providerMessageId: 'em_1' });
    expect(calls[0]?.url).toBe('https://api.resend.com/emails');
    expect(calls[0]?.init.headers).toMatchObject({
      authorization: 'Bearer re_key',
      'idempotency-key': 'ref-1',
    });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      from: OPTIONS.from,
      to: [MESSAGE.to],
      subject: MESSAGE.subject,
      html: MESSAGE.html,
      text: MESSAGE.text,
    });
  });

  it.each([
    ['HTTP error', () => Promise.resolve(Response.json({ message: MESSAGE.to }, { status: 422 }))],
    ['missing ID', () => Promise.resolve(Response.json({}))],
    ['network error', () => Promise.reject(new Error(`cannot reach ${MESSAGE.to}`))],
  ])('fails on %s without leaking the recipient or the link', async (_name, respond) => {
    const error = await provider(respond)
      .resend.send(MESSAGE)
      .catch((e: unknown) => e as Error);
    expect(error).toMatchObject({ name: 'EmailSendError' });
    expect((error as Error).message).not.toMatch(/ayaan|secret-link/);
  });

  it('gives up after the timeout', async () => {
    const { resend } = provider(
      (init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason as Error);
          });
        }),
    );
    await expect(resend.send(MESSAGE)).rejects.toThrow('TimeoutError');
  });
});

describe('createEmailProvider', () => {
  const email = {
    consoleEnabled: false,
    timeoutMs: 1000,
    resend: null,
    magicLinkUrls: { web: 'x', admin: 'x' },
  };

  it('picks console, then Resend, and otherwise fails every send', async () => {
    const consoleOn = { env: 'test' as const, email: { ...email, consoleEnabled: true } };
    expect(createEmailProvider(consoleOn)).toBeInstanceOf(ConsoleEmailProvider);
    const resend = { apiKey: 'k', from: 'a@b.so' };
    expect(createEmailProvider({ env: 'production', email: { ...email, resend } })).toBeInstanceOf(
      ResendEmailProvider,
    );
    await expect(createEmailProvider({ env: 'development', email }).send(MESSAGE)).rejects.toThrow(
      'not configured',
    );
  });

  it('refuses the console provider in production', () => {
    expect(() => new ConsoleEmailProvider('production')).toThrow('must not be used in production');
  });
});
