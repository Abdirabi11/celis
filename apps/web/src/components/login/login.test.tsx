// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCALES } from '@celis/i18n';
import type { Locale } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { TextsProvider } from '@/components/texts';
import { goTo } from '@/lib/post';
import type * as PostModule from '@/lib/post';

import { EmailLinkForm } from './email-link-form';
import { LoginForm } from './login-form';

vi.mock('@/lib/post', async (original) => ({
  ...(await original<typeof PostModule>()),
  goTo: vi.fn(),
}));

const VERSIONS = { termsVersion: '2026-12-28', privacyVersion: '2026-12-29' };
const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', post);
});
afterEach(() => {
  vi.unstubAllGlobals();
  post.mockReset();
  vi.mocked(goTo).mockReset();
  window.location.hash = '';
});
const refuse = (code: string) => {
  post.mockResolvedValueOnce(Response.json({ error: { code } }, { status: 400 }));
};
const accept = (body: object = {}) => {
  post.mockResolvedValueOnce(Response.json(body));
};
const sent = () =>
  post.mock.calls.map(([path, init]) => [path, JSON.parse(init.body as string) as unknown]);

const open = (locale: Locale = 'en') =>
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={APP_MESSAGES[locale]}
      timeZone="Africa/Mogadishu"
    >
      <TextsProvider value={APP_MESSAGES[locale]}>
        <LoginForm next="/en/account/sessions" versions={VERSIONS} />
      </TextsProvider>
    </NextIntlClientProvider>,
  );
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
async function askForCode() {
  open();
  accept({ resendAfterSec: 60 });
  await userEvent.type(screen.getByLabelText('Mobile number'), '061 234 5678');
  await press('Send code');
  await screen.findByRole('heading', { name: 'Enter the code' });
}

describe('by phone', () => {
  it('names the network while typing and refuses wrong numbers at once', async () => {
    open();
    const input = screen.getByLabelText('Mobile number');
    await userEvent.type(input, '63');
    expect(screen.getByText('Network: Telesom')).toBeInTheDocument();
    await press('Send code');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a correct mobile number');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
  });

  it('signs in with the code and goes to the page that was asked for', async () => {
    await askForCode();
    expect(screen.getByText(/\+252 61 234 5678/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New one in 60 seconds' })).toBeDisabled();
    refuse('OTP_INVALID');
    // An Arabic keyboard.
    await userEvent.type(screen.getByLabelText('6-digit code'), '١٢٣٤٥٦');
    await press('Continue');
    expect(await screen.findByText('The code is not correct.')).toBeInTheDocument();
    accept();
    await press('Continue');
    await waitFor(() => {
      expect(goTo).toHaveBeenCalledWith('/en/account/sessions');
    });
    const verify = ['/api/auth/otp/verify', { phone: '+252612345678', code: '123456' }];
    expect(sent()).toEqual([
      ['/api/auth/otp/request', { phone: '+252612345678', locale: 'en' }],
      verify,
      verify,
    ]);
  });

  it('a new account needs both boxes, and sends the versions that were shown', async () => {
    await askForCode();
    refuse('CONSENT_REQUIRED');
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');
    await press('Continue');
    expect(await screen.findByRole('heading', { name: 'Welcome to Celis' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/en/terms');
    const [terms, privacy] = screen.getAllByRole('checkbox');
    if (!terms || !privacy) throw new Error('Two boxes expected');
    expect(terms).not.toBeChecked();
    expect(privacy).toHaveAccessibleName(/version .?2026-12-29/);
    await userEvent.click(terms);
    await press('Accept and create account');
    expect(screen.getByRole('alert')).toHaveTextContent('You need to accept both');
    expect(post).toHaveBeenCalledTimes(2);
    accept();
    await userEvent.click(privacy);
    await press('Accept and create account');
    expect(sent().at(-1)).toEqual([
      '/api/auth/otp/verify',
      { phone: '+252612345678', code: '123456', consent: VERSIONS },
    ]);
    await waitFor(() => {
      expect(goTo).toHaveBeenCalled();
    });
  });

  it('asks for a new code when reading the terms took too long', async () => {
    await askForCode();
    refuse('CONSENT_REQUIRED');
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');
    await press('Continue');
    await screen.findByRole('heading', { name: 'Welcome to Celis' });
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    refuse('OTP_EXPIRED');
    await press('Accept and create account');
    expect(await screen.findByRole('heading', { name: 'Enter the code' })).toBeInTheDocument();
    expect(await screen.findByText('The code has expired. Send a new one.')).toBeInTheDocument();
  });
});

it('counts down again when the API wants a longer wait than it said', async () => {
  open();
  accept({ resendAfterSec: 0 });
  await userEvent.type(screen.getByLabelText('Mobile number'), '612345678');
  await press('Send code');
  post.mockResolvedValueOnce(
    Response.json(
      { error: { code: 'RATE_LIMITED' } },
      { status: 429, headers: { 'retry-after': '42' } },
    ),
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Send a new code' }));
  expect(await screen.findByRole('button', { name: 'New one in 42 seconds' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('Too many attempts');
});

it('by email: sends a link', async () => {
  open();
  await press('Sign in by email');
  await userEvent.type(screen.getByLabelText('Email'), 'amina');
  await press('Send link');
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a correct email address.');
  accept({ resendAfterSec: 60 });
  await userEvent.type(screen.getByLabelText('Email'), '@example.com');
  await press('Send link');
  expect(await screen.findByRole('status')).toHaveTextContent('amina@example.com');
  expect(sent()).toEqual([
    ['/api/auth/email/request', { email: 'amina@example.com', locale: 'en' }],
  ]);
  expect(screen.queryByRole('button', { name: 'Sign in by phone' })).not.toBeInTheDocument();
});

it('the link waits for a tap, and says when it is too old', async () => {
  window.location.hash = `#token=${'a'.repeat(64)}&purpose=login`;
  render(
    <NextIntlClientProvider locale="en" messages={APP_MESSAGES.en} timeZone="Africa/Mogadishu">
      <TextsProvider value={APP_MESSAGES.en}>
        <EmailLinkForm versions={VERSIONS} />
      </TextsProvider>
    </NextIntlClientProvider>,
  );
  expect(post).not.toHaveBeenCalled();
  refuse('MAGIC_LINK_INVALID');
  await press('Continue');
  expect(await screen.findByRole('link', { name: 'Ask for a new link' })).toHaveAttribute(
    'href',
    '/en/login',
  );
  expect(sent()).toEqual([['/api/auth/email/verify', { token: 'a'.repeat(64) }]]);
});

it.each(LOCALES)('is translated: %s', (locale) => {
  open(locale);
  const { title, phone } = APP_MESSAGES[locale].login;
  expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
  expect(screen.getByLabelText(phone)).toBeInTheDocument();
});
