import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { ApiError } from '@celis/api-client';
import type { Schemas } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';

import MyListingsScreen from './app/my-listings';
import { Text } from './components/text';
import { saveTokens } from './lib/session';
import { storage } from './lib/storage';
import { SellingRunner } from './selling/runner';
import { useDay } from './selling/use-day';
import { idOf } from './test/listings';
import { disk } from './test/phone-files';
import { renderApp } from './test/render';
import { connectTo, makeServer } from './test/selling';

const { en } = APP_MESSAGES;
const DAY = 86_400_000;
type Owner = NonNullable<Schemas['ListingDetail']['owner']>;
const owner = (change: Partial<Owner> = {}) =>
  ({
    expiresAt: new Date(Date.now() + 2 * DAY).toISOString(),
    renewalsLeft: 2,
    nextBumpAt: null,
    rejectionReason: null,
    ...change,
  }) as Owner;

let server: ReturnType<typeof makeServer>;
beforeEach(async () => {
  jest.clearAllMocks();
  disk.clear();
  storage.clearAll();
  connectTo('WIFI');
  server = makeServer();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  await saveTokens({ accessToken: 'a', refreshToken: 'r' });
});
afterEach(() => {
  onlineManager.setOnline(true);
});

const open = () =>
  renderApp(
    <>
      <SellingRunner />
      <MyListingsScreen />
    </>,
    'en',
  );
const tap = (id: string) => fireEvent.press(screen.getByTestId(id));

test('renews and bumps an active listing', async () => {
  server.save(idOf(1), { status: 'active', title: 'Nokia 105', owner: owner() });
  await open();
  await screen.findByText('Nokia 105');
  await tap('renew');
  await waitFor(() => {
    expect(server.calls('POST /v1/listings/{id}/renew')).toHaveLength(1);
  });
  await waitFor(() => {
    expect(screen.getByTestId('bump')).toBeEnabled();
  });
  await tap('bump');
  await waitFor(() => {
    expect(server.calls('POST /v1/listings/{id}/bump')).toHaveLength(1);
  });
  await tap('edit');
  expect(router.push).toHaveBeenCalledWith(`/sell/${idOf(1)}`);
});

test('what is not possible yet says when', async () => {
  const next = new Date(Date.now() + 5 * DAY);
  server.save(idOf(1), {
    status: 'active',
    owner: owner({
      nextBumpAt: next.toISOString(),
      expiresAt: new Date(Date.now() + 25 * DAY).toISOString(),
    }),
  });
  await open();
  await screen.findByTestId('own-active');
  expect(screen.getByTestId('renew')).toBeDisabled();
  expect(screen.getByTestId('bump')).toBeDisabled();
  const day = new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Mogadishu',
  }).format(next);
  expect(screen.getByText(`Move to the top: Again from ${day}`)).toBeOnTheScreen();
});

test('asks before it is marked as sold, and moves it to "Sold"', async () => {
  server.save(idOf(1), { status: 'active', owner: owner() });
  await open();
  await screen.findByTestId('own-active');
  await tap('mark-sold');
  expect(server.calls('POST /v1/listings/{id}/mark-sold')).toHaveLength(0);
  await tap('confirm');
  await waitFor(() => {
    expect(screen.queryByTestId('own-active')).toBeNull();
  });
  await tap('mine-sold');
  await screen.findByTestId('own-sold');
});

test('deletes, and explains a refusal', async () => {
  server.save(idOf(1), { status: 'active', owner: owner() });
  server.refusal = new ApiError(409, 'BUMP_TOO_SOON', '', undefined, undefined, undefined);
  await open();
  await screen.findByTestId('own-active');
  await tap('bump');
  expect(await screen.findByText(en.mine.refusals.BUMP_TOO_SOON)).toBeOnTheScreen();
  await waitFor(() => {
    expect(screen.getByTestId('delete')).toBeEnabled();
  });
  await tap('delete');
  await tap('confirm');
  await waitFor(() => {
    expect(server.listings.size).toBe(0);
  });
  expect(await screen.findByText(en.mine.emptyTitle)).toBeOnTheScreen();
});

test('the draft that only this phone has', async () => {
  const form = { title: 'Half done', attributes: {} };
  storage.set(
    'draft:user-1/new',
    JSON.stringify({
      key: 'user-1/new',
      updatedAt: 1,
      draft: {
        mode: 'new',
        step: 'details',
        form: { ...form, categoryId: '', description: '', price: '', cityId: '' },
        photos: [],
        listingId: null,
        saved: null,
        savedAt: null,
        creating: null,
        wantsPublish: false,
      },
    }),
  );
  await open();
  await tap('mine-drafts');
  await screen.findByTestId('local-draft');
  expect(screen.getByText('Half done')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: en.mine.continueDraft }));
  expect(router.navigate).toHaveBeenCalledWith('/post');
});

test('opened for one listing, it shows that one first', async () => {
  server.save(idOf(7), { status: 'expired', title: 'The old one', owner: owner() });
  jest.mocked(useLocalSearchParams).mockReturnValue({ listing: idOf(7) });
  await open();
  await screen.findByText('The old one');
  expect(screen.getByText(en.mine.alreadyHere)).toBeOnTheScreen();
  await tap('mine-active');
  expect(await screen.findByText(en.mine.emptyTitle)).toBeOnTheScreen();
});

test('without internet and without a copy it offers to try again', async () => {
  await act(() => {
    onlineManager.setOnline(false);
  });
  await open();
  expect(await screen.findByText(en.mobile.feedFailed)).toBeOnTheScreen();
});

test.each(['so', 'en', 'ar'] as const)(
  'days are written like on the website (%s)',
  async (locale) => {
    const dates = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2026, month, 3, 22)));
    const Days = () => {
      const day = useDay();
      return <Text testID="days">{dates.map(day).join('|')}</Text>;
    };
    await renderApp(<Days />, locale);
    const format = new Intl.DateTimeFormat(`${locale}-u-nu-latn-ca-gregory`, {
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Mogadishu',
    });
    expect(screen.getByTestId('days')).toHaveTextContent(
      dates.map((date) => format.format(date)).join('|'),
    );
  },
);
