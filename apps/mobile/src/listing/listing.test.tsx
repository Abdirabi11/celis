import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Dimensions, Linking, Share } from 'react-native';

import { ApiError } from '@celis/api-client';
import type { Schemas } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import ListingScreen from '../app/listing/[id]';
import { api } from '../lib/api';
import { clearTokens, saveTokens } from '../lib/session';
import { storage } from '../lib/storage';
import { CATEGORIES, idOf, listing, LOCATIONS } from '../test/listings';
import { photosOnScreen, renderApp, setDirection } from '../test/render';

import { forgetTips } from './contact';
import { pageAt } from './pager';
import { fit, follow, NO_ZOOM, toggleZoom } from './zoom';

const { en } = APP_MESSAGES;
const request = jest.spyOn(api, 'request') as unknown as jest.Mock<
  Promise<unknown>,
  [string, object?]
>;
const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
const share = jest
  .spyOn(Share, 'share')
  .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
let answers: Record<string, unknown>;
const refusal = (status: number, code: string, details?: unknown, retryAfterSec?: number) =>
  new ApiError(status, code, '', details, undefined, retryAfterSec);

const show = async (change: Partial<Schemas['ListingDetail']> = {}) => {
  answers['GET /v1/listings/{id}'] = listing(change);
  await renderApp(<ListingScreen />, 'en');
  await screen.findByRole('header', { name: 'Samsung Galaxy A14' });
};
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const signIn = () => saveTokens({ accessToken: 'a', refreshToken: 'r' });

beforeEach(async () => {
  jest.clearAllMocks();
  setDirection('ltr');
  storage.clearAll();
  forgetTips();
  await clearTokens();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: `${idOf(1)}-samsung-galaxy` });
  answers = { 'GET /v1/categories': CATEGORIES, 'GET /v1/locations': LOCATIONS };
  request.mockImplementation((operation) => {
    const answer = answers[operation];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
});

describe('what it shows', () => {
  test('everything about the listing and its seller; the view is counted', async () => {
    await show();
    for (const text of [
      '$95.50',
      'Used for a year.',
      'Like new',
      'Samsung',
      '88 %',
      'Hodan, Mogadishu, near Bakaara market',
      'Asha',
      'Member since 2026',
      'Phone verified',
      'Meet in a public place.',
    ]) {
      expect(await screen.findByText(text)).toBeOnTheScreen();
    }
    expect(request).toHaveBeenCalledWith('POST /v1/listings/{id}/view', {
      path: { id: idOf(1) },
    });
  });

  test('sold: says so, and offers no contact', async () => {
    await show({ status: 'sold' });
    expect(screen.getByText(en.listing.soldText)).toBeOnTheScreen();
    expect(screen.queryByTestId('call')).toBeNull();
    expect(screen.queryByTestId('favorite')).toBeNull();
    expect(request).not.toHaveBeenCalledWith('POST /v1/listings/{id}/view', expect.anything());
  });

  test('gone for good: offers similar ones', async () => {
    answers['GET /v1/listings/{id}'] = refusal(404, 'NOT_FOUND', {
      gone: { category: 'smartphones', city: 'mogadishu' },
    });
    await renderApp(<ListingScreen />, 'en');
    expect(await screen.findByText(en.listing.goneText)).toBeOnTheScreen();
    await press(en.listing.similar);
    expect(router.navigate).toHaveBeenCalledWith('/search');
  });

  test('a broken link and a broken connection are not the same', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'nonsense' });
    const view = await renderApp(<ListingScreen />, 'en');
    expect(screen.getByText(en.listing.goneTitle)).toBeOnTheScreen();
    await view.unmount();

    jest.mocked(useLocalSearchParams).mockReturnValue({ id: idOf(1) });
    answers['GET /v1/listings/{id}'] = new Error('down');
    await renderApp(<ListingScreen />, 'en');
    expect(await screen.findByText(en.mobile.listingFailed)).toBeOnTheScreen();
    answers['GET /v1/listings/{id}'] = listing();
    await press(en.common.retry);
    expect(await screen.findByText('$95.50')).toBeOnTheScreen();
  });

  test('a session that has just ended does not hide the listing', async () => {
    request.mockImplementation((operation, options) => {
      if (operation !== 'GET /v1/listings/{id}') return Promise.resolve(answers[operation]);
      return (options as { auth: boolean }).auth
        ? Promise.reject(refusal(401, 'UNAUTHENTICATED'))
        : Promise.resolve(listing({ viewer: null }));
    });
    await renderApp(<ListingScreen />, 'en');
    expect(await screen.findByText('$95.50')).toBeOnTheScreen();
  });
});

describe('contact', () => {
  const contact = {
    phone: '+252612345678',
    whatsappUrl: 'https://wa.me/252612345678?text=Hello',
    safetyTips: [],
  };

  test('visitors sign in first', async () => {
    await show({ viewer: null });
    await press(en.mobile.call);
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(request).not.toHaveBeenCalledWith('POST /v1/listings/{id}/contact', expect.anything());
  });

  test('call: tips once, then the number, and the phone app opens', async () => {
    await signIn();
    await show();
    answers['POST /v1/listings/{id}/contact'] = contact;
    await press(en.mobile.call);
    expect(request).not.toHaveBeenCalledWith('POST /v1/listings/{id}/contact', expect.anything());
    await press(en.actions.tipsAccept);
    expect(await screen.findByText(/\+252 61 234 5678/)).toBeOnTheScreen();
    expect(openURL).toHaveBeenCalledWith('tel:+252612345678');
    expect(request).toHaveBeenCalledWith('POST /v1/listings/{id}/contact', {
      path: { id: idOf(1) },
      body: { channel: 'call', locale: 'en' },
    });

    await press(en.actions.whatsapp);
    await waitFor(() => {
      expect(openURL).toHaveBeenLastCalledWith(contact.whatsappUrl);
    });
  });

  test('a phone that cannot call still shows the number', async () => {
    await signIn();
    await show();
    answers['POST /v1/listings/{id}/contact'] = contact;
    openURL.mockRejectedValueOnce(new Error('No app for tel:'));
    await press(en.mobile.call);
    await press(en.actions.tipsAccept);
    expect(await screen.findByTestId('phone-number')).toBeOnTheScreen();
  });

  test.each([
    [refusal(403, 'PHONE_REQUIRED'), en.codes.PHONE_REQUIRED],
    [refusal(429, 'RATE_LIMITED', undefined, 60), en.codes.RATE_LIMITED],
    [refusal(429, 'RATE_LIMITED', undefined, 40_000), en.codes.CONTACT_LIMIT],
  ])('explains %s', async (error, text) => {
    await signIn();
    await show();
    answers['POST /v1/listings/{id}/contact'] = error;
    await press(en.mobile.call);
    await press(en.actions.tipsAccept);
    expect(await screen.findByText(text)).toBeOnTheScreen();
  });

  test('only the ways that the seller allows', async () => {
    await show({ contactPrefs: { call: false, whatsapp: true, chat: false } });
    expect(screen.queryByTestId('call')).toBeNull();
    expect(screen.getByTestId('whatsapp')).toBeOnTheScreen();
  });
});

describe('actions', () => {
  test('saving shows at once, and goes back when it fails', async () => {
    await signIn();
    await show();
    await press(en.actions.favorite);
    expect(screen.getByRole('button', { name: en.actions.favorited })).toBeOnTheScreen();
    expect(request).toHaveBeenCalledWith('POST /v1/favorites/{listingId}', {
      path: { listingId: idOf(1) },
    });
    answers['DELETE /v1/favorites/{listingId}'] = refusal(503, 'SERVICE_UNAVAILABLE');
    await press(en.actions.favorited);
    expect(await screen.findByText(en.codes.SERVICE_UNAVAILABLE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: en.actions.favorited })).toBeOnTheScreen();
  });

  test('shares the address of the website', async () => {
    await show();
    await press(en.actions.share);
    expect(JSON.stringify(share.mock.calls[0]?.[0])).toContain(
      `/en/listing/${idOf(1)}-samsung-galaxy-a14`,
    );
  });

  test('a report needs a reason', async () => {
    await signIn();
    await show();
    await press(en.actions.report);
    await press(en.actions.reportSend);
    expect(screen.getByText(en.actions.reasonNeeded)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: en.actions.reasons.scam }));
    await fireEvent.changeText(screen.getByLabelText(en.actions.reportDetails), ' wants EVC ');
    await press(en.actions.reportSend);
    expect(await screen.findByText(en.actions.reportDone)).toBeOnTheScreen();
    expect(request).toHaveBeenCalledWith('POST /v1/reports', {
      body: { targetType: 'listing', targetId: idOf(1), reason: 'scam', details: 'wants EVC' },
    });
  });

  test('blocking asks first, hides the contact, and can be taken back', async () => {
    await signIn();
    await show();
    await press(en.actions.block);
    expect(request).not.toHaveBeenCalledWith('POST /v1/blocks/{userId}', expect.anything());
    // The API now says the same.
    answers['GET /v1/listings/{id}'] = listing({
      viewer: { isFavorite: false, hasBlockedSeller: true },
    });
    await fireEvent.press(screen.getByTestId('confirm-block'));
    expect(await screen.findByText(en.actions.blocked)).toBeOnTheScreen();
    expect(screen.queryByTestId('call')).toBeNull();
    expect(screen.getByRole('button', { name: en.actions.unblock })).toBeOnTheScreen();
  });
});

describe('photos', () => {
  const loaded = () => JSON.stringify(photosOnScreen()).match(/\w+-full/g);

  test('load when they come into view; the large view opens with a tap', async () => {
    await show();
    expect(loaded()).toEqual(['one-full']);
    await fireEvent.scroll(screen.getByTestId('pager'), {
      nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
    });
    expect(loaded()).toEqual(['one-full', 'two-full']);
    expect(screen.getByText('2 / 2')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('photo-2'));
    await fireEvent.press(screen.getByTestId('close-photo'));
    expect(screen.queryByTestId('close-photo')).toBeNull();
  });

  test('pages are counted from the right in Arabic', () => {
    expect([0, 360, 720].map((x) => pageAt(x, 360, 3, false))).toEqual([0, 1, 2]);
    expect([0, 360, 720].map((x) => pageAt(x, 360, 3, true))).toEqual([2, 1, 0]);
    // While the phone bounces at the end, or before it knows its size.
    expect(pageAt(900, 360, 3, false)).toBe(2);
    expect(pageAt(-50, 360, 3, false)).toBe(0);
    expect(pageAt(100, 0, 3, false)).toBe(0);
  });

  test('zoom follows the fingers, and never shows an empty edge', () => {
    const size = { width: 300, height: 600 };
    const at = (pageX: number, pageY: number) => ({ pageX, pageY });
    const grip = { zoom: NO_ZOOM, fingers: [at(100, 300), at(200, 300)] };
    // Around the middle: larger, and not moved.
    expect(follow(grip, [at(50, 300), at(250, 300)], size)).toEqual({ scale: 2, x: 0, y: 0 });
    // Never smaller than the frame, never larger than makes sense.
    expect(follow(grip, [at(140, 300), at(160, 300)], size)).toEqual(NO_ZOOM);
    expect(follow(grip, [at(0, 300), at(900, 300)], size).scale).toBe(4);
    // What was between the fingers at the left edge stays there.
    const corner = { zoom: NO_ZOOM, fingers: [at(0, 300), at(20, 300)] };
    expect(follow(corner, [at(0, 300), at(40, 300)], size)).toMatchObject({ scale: 2, x: 150 });

    const zoomed = { scale: 2, x: 0, y: 0 };
    expect(follow({ zoom: zoomed, fingers: [at(0, 0)] }, [at(40, -20)], size)).toEqual({
      scale: 2,
      x: 40,
      y: -20,
    });
    expect(fit({ scale: 2, x: 999, y: -999 }, size)).toEqual({ scale: 2, x: 150, y: -300 });
    expect(toggleZoom(NO_ZOOM).scale).toBe(2.5);
    expect(toggleZoom(zoomed)).toEqual(NO_ZOOM);
  });
});

test.each(LOCALES)('is translated: %s', async (locale) => {
  setDirection(locale === 'ar' ? 'rtl' : 'ltr');
  answers['GET /v1/listings/{id}'] = listing();
  await renderApp(<ListingScreen />, locale);
  const { listing: texts, mobile } = APP_MESSAGES[locale];
  expect(await screen.findByText(texts.description)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: mobile.call })).toBeOnTheScreen();
  await act(() => Promise.resolve());
});
