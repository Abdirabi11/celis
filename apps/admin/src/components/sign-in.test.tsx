// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadPage } from '@/lib/navigate';

import { EmailLinkForm } from './email-link-form';
import { QrCode } from './qr-code';
import { ResumeSession } from './resume-session';
import { SignInForm } from './sign-in-form';
import { TwoFactorForm } from './two-factor-form';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/lib/navigate', () => ({ loadPage: vi.fn() }));

const post = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', post);
  post.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const failure = (status: number, code: string) => Response.json({ error: { code } }, { status });
const sent = () =>
  post.mock.calls.map(([path, init]) => [path, JSON.parse(init?.body as string) as unknown]);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('SignInForm', () => {
  async function requestCode() {
    render(<SignInForm next="/users" />);
    await userEvent.type(screen.getByLabelText('Phone number'), '061 234 5678');
    await click('Send code');
    return screen.findByLabelText('6-digit code');
  }

  it('sends a code, checks it and goes on to the second factor', async () => {
    const input = await requestCode();
    await userEvent.type(input, '123456');
    await click('Continue');
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login/two-factor?next=%2Fusers');
    });
    expect(sent()).toEqual([
      ['/api/auth/otp/request', { phone: '061 234 5678' }],
      ['/api/auth/otp/verify', { phone: '061 234 5678', code: '123456' }],
    ]);
  });

  it('explains a wrong code and stays on it', async () => {
    const input = await requestCode();
    post.mockResolvedValueOnce(failure(400, 'OTP_INVALID'));
    await userEvent.type(input, '000000');
    await click('Continue');
    expect(await screen.findByText('The code is not correct.')).toBeInTheDocument();
    expect(input).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('allows a new code after a minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await requestCode();
    expect(screen.getByRole('button', { name: /New code in/ })).toBeDisabled();
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(screen.getByRole('button', { name: 'Send a new code' })).toBeEnabled();
  });

  it('sends an email link', async () => {
    render(<SignInForm next="/" />);
    await userEvent.click(screen.getByRole('tab', { name: 'Email' }));
    await userEvent.type(screen.getByLabelText('Email address'), 'a@example.com');
    await click('Send link');
    expect(await screen.findByText(/sign-in link to a@example.com/)).toBeInTheDocument();
  });

  it('has a text for errors it does not know', async () => {
    post.mockResolvedValueOnce(failure(418, 'TEAPOT'));
    render(<SignInForm next="/" />);
    await userEvent.type(screen.getByLabelText('Phone number'), '1');
    await click('Send code');
    expect(await screen.findByText('Something went wrong. Try again.')).toBeInTheDocument();
  });
});

describe('before the script runs', () => {
  it('no form can be sent: the browser would put its fields in the address', () => {
    for (const form of [<SignInForm key="1" next="/" />, <TwoFactorForm key="2" next="/" />]) {
      expect(renderToString(form)).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    }
  });
});

describe('EmailLinkForm', () => {
  it('uses the link only after a click', async () => {
    window.location.hash = '#token=abc&purpose=login';
    render(<EmailLinkForm />);
    expect(post).not.toHaveBeenCalled();
    await click('Continue');
    expect(sent()).toEqual([['/api/auth/email/verify', { token: 'abc' }]]);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login/two-factor');
    });
  });
});

describe('TwoFactorForm', () => {
  it('opens the page that was asked for', async () => {
    render(<TwoFactorForm next="/users" />);
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');
    await click('Verify');
    await waitFor(() => {
      expect(loadPage).toHaveBeenCalledWith('/users');
    });
  });

  it('explains a used code', async () => {
    post.mockResolvedValueOnce(failure(400, 'TWO_FACTOR_INVALID'));
    render(<TwoFactorForm next="/" />);
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');
    await click('Verify');
    expect(await screen.findByText(/already used/)).toBeInTheDocument();
    expect(loadPage).not.toHaveBeenCalled();
  });
});

describe('ResumeSession', () => {
  it.each([
    [true, 1],
    [false, 0],
  ])('signed in: %s', async (signedIn, times) => {
    post.mockResolvedValueOnce(Response.json({ signedIn }));
    render(<ResumeSession next="/queue" />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(loadPage).toHaveBeenCalledTimes(times);
  });
});

describe('QrCode', () => {
  it('is an image with a name', () => {
    render(<QrCode value="otpauth://totp/x?secret=ABC" label="QR" />);
    expect(screen.getByRole('img', { name: 'QR' }).querySelector('path')).not.toBeNull();
  });
});
