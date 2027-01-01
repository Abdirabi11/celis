import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';

import { ApiError, NetworkError } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import EmailLink from '../app/email-link';
import Login from '../app/login';
import { api } from '../lib/api';
import { clearTokens, getSessionStatus } from '../lib/session';
import { storage } from '../lib/storage';
import { renderApp } from '../test/render';

const mockSms: { listener?: (event: { text: string }) => void } = {};
const mockStart = jest.fn(() => Promise.resolve());
jest.mock('../../modules/sms-code', () => ({
  SmsCode: {
    start: () => mockStart(),
    stop: () => Promise.resolve(),
    addListener: (_name: string, listener: (event: { text: string }) => void) => {
      mockSms.listener = listener;
      return { remove: jest.fn() };
    },
  },
}));

const { en } = APP_MESSAGES;
const request = jest.spyOn(api, 'request') as unknown as jest.Mock<
  Promise<unknown>,
  [string, { body?: object }?]
>;
const refusal = (code: string, retryAfterSec?: number) =>
  new ApiError(400, code, '', undefined, undefined, retryAfterSec);
const SESSION = {
  accessToken: 'secret-access',
  refreshToken: 'secret-refresh',
  user: { displayName: 'Cali' },
};
const TOKEN = 't'.repeat(64);

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const bodies = (operation: string) =>
  request.mock.calls.filter(([name]) => name === operation).map(([, options]) => options?.body);

async function askForCode() {
  request.mockResolvedValueOnce({ resendAfterSec: 60 });
  await renderApp(<Login />, 'en');
  await fireEvent.changeText(screen.getByLabelText(en.login.phone), '0612345678');
  await press(en.login.sendCode);
  await screen.findByRole('header', { name: en.login.codeTitle });
}
const typeCode = (code: string) => fireEvent.changeText(screen.getByTestId('code'), code);

beforeEach(async () => {
  request.mockReset();
  jest.clearAllMocks();
  storage.clearAll();
  await clearTokens();
});

describe('by phone', () => {
  test('formats the number, names the network, and refuses wrong numbers at once', async () => {
    await renderApp(<Login />, 'en');
    const input = screen.getByLabelText(en.login.phone);
    await fireEvent.changeText(input, '63');
    expect(screen.getByText('Network: Telesom')).toBeOnTheScreen();
    await press(en.login.sendCode);
    expect(screen.getByText(en.codes.INVALID_PHONE)).toBeOnTheScreen();
    expect(request).not.toHaveBeenCalled();

    await fireEvent.changeText(input, '0612345678');
    expect(input).toHaveProp('value', '61 234 5678');
    expect(screen.queryByText(en.codes.INVALID_PHONE)).toBeNull();
  });

  test('signs in with the sixth digit, and keeps the tokens in secure storage only', async () => {
    await askForCode();
    expect(bodies('POST /v1/auth/otp/request')).toEqual([{ phone: '+252612345678', locale: 'en' }]);
    expect(screen.getByText(/\+252 61 234 5678/)).toBeOnTheScreen();

    request.mockRejectedValueOnce(refusal('OTP_INVALID'));
    await typeCode('111111');
    expect(await screen.findByText(en.codes.OTP_INVALID)).toBeOnTheScreen();

    request.mockResolvedValueOnce(SESSION);
    // An Arabic keyboard.
    await typeCode('١٢٣٤٥٦');
    await waitFor(() => {
      expect(router.back).toHaveBeenCalledTimes(1);
    });
    expect(bodies('POST /v1/auth/otp/verify')[1]).toMatchObject({
      phone: '+252612345678',
      code: '123456',
      deviceId: expect.any(String) as string,
    });
    expect(getSessionStatus()).toBe('signedIn');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'celis.session',
      expect.stringContaining('secret-refresh'),
    );
    const unencrypted = storage.getAllKeys().map((key) => storage.getString(key));
    expect(JSON.stringify(unencrypted)).not.toContain('secret-');
  });

  test('reads the SMS after the user agreed, and signs in by itself', async () => {
    await askForCode();
    // Before the request: the SMS can be faster than the answer.
    expect(mockStart.mock.invocationCallOrder[0]).toBeLessThan(
      request.mock.invocationCallOrder[0] ?? 0,
    );
    request.mockResolvedValueOnce(SESSION);
    await act(() => {
      mockSms.listener?.({ text: 'Celis: your code is 654321. It expires in 5 minutes.' });
    });
    await waitFor(() => {
      expect(router.back).toHaveBeenCalled();
    });
    expect(bodies('POST /v1/auth/otp/verify')).toMatchObject([{ code: '654321' }]);
  });

  test('a new account accepts both documents first, and is then asked for a name', async () => {
    await askForCode();
    request.mockRejectedValueOnce(refusal('CONSENT_REQUIRED'));
    await typeCode('123456');
    await screen.findByRole('header', { name: en.consent.title });

    const [terms, privacy] = screen.getAllByRole('checkbox');
    if (!terms || !privacy) throw new Error('Two boxes expected');
    expect(terms).not.toBeChecked();
    await fireEvent.press(screen.getByRole('link', { name: 'terms of use' }));
    expect(router.push).toHaveBeenCalledWith('/legal/terms');
    await fireEvent.press(terms);
    await press(en.consent.accept);
    expect(screen.getByText(en.consent.needed)).toBeOnTheScreen();
    expect(bodies('POST /v1/auth/otp/verify')).toHaveLength(1);

    request.mockResolvedValueOnce({ ...SESSION, user: { displayName: null } });
    await fireEvent.press(privacy);
    await press(en.consent.accept);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/profile?first=1');
    });
    expect(bodies('POST /v1/auth/otp/verify')[1]).toMatchObject({
      code: '123456',
      consent: { termsVersion: expect.any(String) as string },
    });
  });

  test('asks for an update when the API wants newer documents than the app has', async () => {
    await askForCode();
    request.mockRejectedValue(refusal('CONSENT_REQUIRED'));
    await typeCode('123456');
    await screen.findByRole('header', { name: en.consent.title });
    for (const box of screen.getAllByRole('checkbox')) await fireEvent.press(box);
    await press(en.consent.accept);
    expect(await screen.findByText(en.mobile.updateNeeded)).toBeOnTheScreen();
  });

  test('goes back to the code when reading the documents took too long', async () => {
    await askForCode();
    request.mockRejectedValueOnce(refusal('CONSENT_REQUIRED'));
    await typeCode('123456');
    await screen.findByRole('header', { name: en.consent.title });
    for (const box of screen.getAllByRole('checkbox')) await fireEvent.press(box);
    request.mockRejectedValueOnce(refusal('OTP_EXPIRED'));
    await press(en.consent.accept);
    expect(await screen.findByText(en.codes.OTP_EXPIRED)).toBeOnTheScreen();
    expect(screen.getByTestId('code')).toBeOnTheScreen();
  });

  test.each(['OTP_INVALID', 'OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED', 'RATE_LIMITED'] as const)(
    'explains %s',
    async (code) => {
      await askForCode();
      request.mockRejectedValueOnce(refusal(code));
      await typeCode('123456');
      expect(await screen.findByText(en.codes[code])).toBeOnTheScreen();
    },
  );

  test.each([
    [refusal('PHONE_NOT_SUPPORTED'), en.codes.PHONE_NOT_SUPPORTED],
    [refusal('OTP_DELIVERY_FAILED'), en.codes.OTP_DELIVERY_FAILED],
    [new NetworkError('offline'), en.codes.SERVICE_UNAVAILABLE],
    [refusal('SOMETHING_NEW'), en.codes.fallback],
  ])('explains why no code was sent: %s', async (error, text) => {
    await renderApp(<Login />, 'en');
    await fireEvent.changeText(screen.getByLabelText(en.login.phone), '612345678');
    request.mockRejectedValueOnce(error);
    await press(en.login.sendCode);
    expect(await screen.findByText(text)).toBeOnTheScreen();
  });
});

describe('sending again', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('counts down, and starts over when the API wants a longer wait', async () => {
    await askForCode();
    expect(screen.getByRole('button', { name: 'New one in 60 seconds' })).toBeDisabled();
    await act(() => jest.advanceTimersByTimeAsync(60_000));
    request.mockRejectedValueOnce(refusal('RATE_LIMITED', 42));
    await press(en.login.resend);
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('button', { name: 'New one in 42 seconds' })).toBeDisabled();
    expect(screen.getByText(en.codes.RATE_LIMITED)).toBeOnTheScreen();
  });
});

describe('by email', () => {
  test('sends a link', async () => {
    await renderApp(<Login />, 'en');
    await press(en.login.useEmail);
    await fireEvent.changeText(screen.getByLabelText(en.login.email), 'amina');
    await press(en.login.sendLink);
    expect(screen.getByText(en.codes.INVALID_EMAIL)).toBeOnTheScreen();
    request.mockResolvedValueOnce({ resendAfterSec: 60 });
    await fireEvent.changeText(screen.getByLabelText(en.login.email), ' amina@example.com ');
    await press(en.login.sendLink);
    expect(await screen.findByText(/amina@example\.com/)).toBeOnTheScreen();
    expect(bodies('POST /v1/auth/email/magic-link')).toEqual([
      { email: 'amina@example.com', locale: 'en' },
    ]);
  });

  test('the link waits for a tap', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ token: TOKEN });
    await renderApp(<EmailLink />, 'en');
    expect(request).not.toHaveBeenCalled();
    request.mockRejectedValueOnce(refusal('MAGIC_LINK_INVALID'));
    await press(en.login.continue);
    expect(await screen.findByText(en.codes.MAGIC_LINK_INVALID)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: en.login.newLink })).toBeOnTheScreen();

    request.mockResolvedValueOnce(SESSION);
    await press(en.login.continue);
    await waitFor(() => {
      expect(router.back).toHaveBeenCalled();
    });
    expect(bodies('POST /v1/auth/email/verify')[1]).toMatchObject({ token: TOKEN });
  });
});

test.each(LOCALES)('is translated, with a way to skip on the first start: %s', async (locale) => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ first: '1' });
  await renderApp(<Login />, locale);
  const { login, mobile } = APP_MESSAGES[locale];
  expect(screen.getByRole('header', { name: login.title })).toBeOnTheScreen();
  expect(screen.getByText('+252')).toBeOnTheScreen();
  await press(mobile.skip);
  expect(router.back).toHaveBeenCalledTimes(1);
});
