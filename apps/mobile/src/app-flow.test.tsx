import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { reloadAppAsync } from 'expo';

import type { Schemas } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';

import Language from './app/language';
import Settings from './app/settings';
import { Banners } from './components/banners';
import { Feed } from './components/feed';
import { api } from './lib/api';
import { renderApp, setDirection } from './test/render';

const { so, ar } = APP_MESSAGES;
const request = jest.spyOn(api, 'request') as unknown as jest.Mock<Promise<unknown>, [string]>;

const listing = (id: string, title: string): Schemas['ListingCard'] => ({
  id,
  title,
  priceMinor: 9500,
  currency: 'USD',
  city: 'Muqdisho',
  district: 'Hodan',
  image: null,
  blurhash: null,
  publishedAt: '2027-01-01T00:00:00Z',
});

beforeEach(() => {
  setDirection('ltr');
  request.mockReset();
  request.mockResolvedValue({ status: 'ok' });
});
afterEach(() => {
  onlineManager.setOnline(true);
});

test('choosing Arabic changes the texts at once and offers the restart', async () => {
  await renderApp(
    <>
      <Language />
      <Banners />
    </>,
  );
  expect(screen.queryByText(so.mobile.restartTitle)).toBeNull();

  await fireEvent.press(screen.getByRole('radio', { name: 'العربية' }));
  expect(screen.getByText(ar.mobile.restartText)).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: ar.mobile.restart }));
  expect(reloadAppAsync).toHaveBeenCalledTimes(1);
});

test('English needs no restart', async () => {
  await renderApp(
    <>
      <Language />
      <Banners />
    </>,
  );
  await fireEvent.press(screen.getByRole('radio', { name: 'English' }));
  expect(screen.queryByText(APP_MESSAGES.en.mobile.restartTitle)).toBeNull();
});

test('the settings tell whether the server answers', async () => {
  request.mockImplementation((operation) =>
    Promise.resolve(operation === 'GET /v1/locations' ? { regions: [] } : { status: 'ok' }),
  );
  await renderApp(<Settings />);
  expect(await screen.findByText(so.mobile.serverOk)).toBeOnTheScreen();
  expect(request).toHaveBeenCalledWith('GET /health/live', expect.anything());

  request.mockRejectedValue(new Error('down'));
  await fireEvent.press(screen.getByRole('button', { name: so.common.retry }));
  expect(await screen.findByText(so.mobile.serverDown)).toBeOnTheScreen();
});

test('the offline message comes and goes with the connection', async () => {
  await renderApp(<Banners />);
  expect(screen.queryByText(so.common.offline)).toBeNull();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(screen.getByText(so.common.offline)).toBeOnTheScreen();
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(screen.queryByText(so.common.offline)).toBeNull();
});

test('the feed shows listings', async () => {
  request.mockResolvedValue({ listings: [listing('1', 'Tecno Spark')], nextCursor: null });
  await renderApp(<Feed city="mogadishu" />);
  expect(await screen.findByText('Tecno Spark')).toBeOnTheScreen();
  expect(screen.getByText('$95')).toBeOnTheScreen();
});

test('a failed feed can be tried again', async () => {
  request.mockRejectedValueOnce(new Error('down'));
  await renderApp(<Feed city="mogadishu" />);
  expect(await screen.findByText(so.mobile.feedFailed)).toBeOnTheScreen();
  request.mockResolvedValue({ listings: [], nextCursor: null });
  await fireEvent.press(screen.getByRole('button', { name: so.common.retry }));
  expect(await screen.findByText(so.home.emptyTitle)).toBeOnTheScreen();
});

test('without internet and without a copy, the feed does not load for ever', async () => {
  onlineManager.setOnline(false);
  await renderApp(<Feed city="mogadishu" />);
  expect(screen.getByText(so.mobile.feedFailed)).toBeOnTheScreen();
});
