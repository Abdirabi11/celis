import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { reloadAppAsync } from 'expo';
import { router, useLocalSearchParams } from 'expo-router';

import { ApiError } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';

import Settings from './app/(tabs)/settings';
import DeleteAccount from './app/delete-account';
import Onboarding from './app/onboarding';
import Profile from './app/profile';
import { Banners } from './components/banners';
import { Blocked } from './components/blocked';
import { api } from './lib/api';
import { blockSession, clearTokens, getSessionStatus, saveTokens } from './lib/session';
import { storage } from './lib/storage';
import { renderApp, setDirection } from './test/render';

const { so, en, ar } = APP_MESSAGES;
const LOCATIONS = {
  regions: [
    { cities: [{ id: 'id-hargeisa', slug: 'hargeisa', name: 'Hargeisa', isLaunchCity: false }] },
    { cities: [{ id: 'id-mogadishu', slug: 'mogadishu', name: 'Mogadishu', isLaunchCity: true }] },
  ],
};
const ME = {
  displayName: 'Cali',
  avatarUrl: null,
  identities: [{ isPrimary: true, maskedValue: '+252 61 ••• ••78' }],
};

/** What the API answers, by operation. A missing one fails like a broken connection. */
let answers: Record<string, unknown>;
const request = jest.spyOn(api, 'request') as unknown as jest.Mock<
  Promise<unknown>,
  [string, { body?: object }?]
>;
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const signedIn = () => saveTokens({ accessToken: 'a', refreshToken: 'r' });

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  storage.clearAll();
  setDirection('ltr');
  await clearTokens();
  answers = { 'GET /v1/locations': LOCATIONS, 'GET /v1/me': ME, 'GET /health/live': {} };
  request.mockImplementation((operation) =>
    operation in answers ? Promise.resolve(answers[operation]) : Promise.reject(new Error('down')),
  );
});

describe('first start', () => {
  test('language, then city, then the sign-in over the home screen', async () => {
    await renderApp(<Onboarding />, 'so');
    await fireEvent.press(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByText(en.mobile.chooseLanguage)).toBeOnTheScreen();
    await press(en.login.continue);
    expect(reloadAppAsync).not.toHaveBeenCalled();

    const mogadishu = await screen.findByRole('radio', { name: /^Mogadishu/ });
    expect(mogadishu).toBeChecked();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Hargeisa' }));
    await press(en.login.continue);
    expect(storage.getString('city')).toBe('hargeisa');
    expect(storage.getBoolean('onboarded')).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(router.push).toHaveBeenCalledWith('/login?first=1');
  });

  test('Arabic turns the screens around, and goes on with the city afterwards', async () => {
    const view = await renderApp(<Onboarding />, 'so');
    await fireEvent.press(screen.getByRole('radio', { name: 'العربية' }));
    await press(ar.login.continue);
    expect(reloadAppAsync).toHaveBeenCalledTimes(1);

    await view.unmount();
    setDirection('rtl');
    await renderApp(<Onboarding />, 'ar');
    expect(screen.getByRole('header', { name: ar.home.chooseCity })).toBeOnTheScreen();
  });

  test('does not ask to sign in again after coming from an email link', async () => {
    await signedIn();
    storage.set('language-chosen', true);
    await renderApp(<Onboarding />, 'en');
    await press(en.login.continue);
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(router.push).not.toHaveBeenCalled();
  });

  test('works without internet', async () => {
    answers = {};
    storage.set('language-chosen', true);
    await renderApp(<Onboarding />, 'so');
    expect(screen.getByRole('radio', { name: /^Muqdisho/ })).toBeChecked();
    await press(so.login.continue);
    expect(router.replace).toHaveBeenCalledWith('/');
  });
});

describe('profile', () => {
  test('after the first sign-in: saves the name and the city chosen before', async () => {
    await signedIn();
    jest.mocked(useLocalSearchParams).mockReturnValue({ first: '1' });
    answers['GET /v1/me'] = { ...ME, displayName: null };
    answers['PATCH /v1/me'] = ME;
    await renderApp(<Profile />, 'en');
    await waitFor(() => {
      expect(request).toHaveBeenCalledWith('GET /v1/locations', expect.anything());
    });
    const input = screen.getByLabelText(en.profile.name);
    await fireEvent.changeText(input, '7');
    await press(en.common.save);
    expect(screen.getByText(en.mobile.nameInvalid)).toBeOnTheScreen();

    await fireEvent.changeText(input, '  Cali   Axmed ');
    await press(en.common.save);
    await waitFor(() => {
      expect(router.back).toHaveBeenCalled();
    });
    expect(request).toHaveBeenCalledWith('PATCH /v1/me', {
      body: { displayName: 'Cali Axmed', defaultCityId: 'id-mogadishu' },
    });
  });

  test('explains a name that is not allowed', async () => {
    await signedIn();
    request.mockImplementation((operation) =>
      operation === 'PATCH /v1/me'
        ? Promise.reject(
            new ApiError(400, 'DISPLAY_NAME_NOT_ALLOWED', '', undefined, undefined, undefined),
          )
        : Promise.resolve(answers[operation]),
    );
    await renderApp(<Profile />, 'en');
    await screen.findByDisplayValue('Cali');
    await press(en.common.save);
    expect(await screen.findByText(en.codes.DISPLAY_NAME_NOT_ALLOWED)).toBeOnTheScreen();
  });
});

describe('settings', () => {
  test('without an account: offers to sign in, and nothing to leave', async () => {
    await renderApp(<Settings />, 'en');
    await press(en.login.title);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.queryByTestId('sign-out')).toBeNull();
    expect(request).not.toHaveBeenCalledWith('GET /v1/me', expect.anything());
  });

  test('signing out works without internet too', async () => {
    await signedIn();
    await renderApp(<Settings />, 'en');
    expect(await screen.findByText('Cali')).toBeOnTheScreen();
    await press(en.account.logout);
    await waitFor(() => {
      expect(getSessionStatus()).toBe('signedOut');
    });
    expect(request).toHaveBeenCalledWith('POST /v1/auth/logout', expect.anything());
    expect(screen.queryByText('Cali')).toBeNull();
  });

  test('deleting the account needs a tick first', async () => {
    await signedIn();
    answers['DELETE /v1/me'] = undefined;
    await renderApp(<DeleteAccount />, 'en');
    await press(en.deletion.action);
    expect(screen.getByText(en.deletion.confirmNeeded)).toBeOnTheScreen();
    expect(request).not.toHaveBeenCalledWith('DELETE /v1/me');
    await fireEvent.press(screen.getByRole('checkbox'));
    await press(en.deletion.action);
    expect(await screen.findByText(en.deletion.doneTitle)).toBeOnTheScreen();
    expect(getSessionStatus()).toBe('signedOut');
  });
});

test('an expired session offers to sign in again', async () => {
  await renderApp(<Banners />, 'en');
  expect(screen.queryByText(en.login.expired)).toBeNull();
  await act(() => clearTokens('expired'));
  expect(screen.getByText(en.login.expired)).toBeOnTheScreen();
  await press(en.login.title);
  expect(router.push).toHaveBeenCalledWith('/login');
});

test('a blocked account can ask again, or sign out', async () => {
  await signedIn();
  blockSession('suspended');
  answers = {};
  await renderApp(<Blocked status="suspended" />, 'en');
  expect(screen.getByRole('header', { name: en.codes.ACCOUNT_SUSPENDED })).toBeOnTheScreen();
  await press(en.mobile.checkAgain);
  expect(getSessionStatus()).toBe('suspended');

  answers = { 'GET /v1/me': ME };
  await press(en.mobile.checkAgain);
  await waitFor(() => {
    expect(getSessionStatus()).toBe('signedIn');
  });

  blockSession('banned');
  await press(en.account.logout);
  await waitFor(() => {
    expect(getSessionStatus()).toBe('signedOut');
  });
});
