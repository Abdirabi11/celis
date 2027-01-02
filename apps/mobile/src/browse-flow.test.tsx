import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { APP_MESSAGES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import Favorites from './app/(tabs)/favorites';
import Home from './app/(tabs)/index';
import Search from './app/(tabs)/search';
import { api } from './lib/api';
import { noteAnswer } from './lib/connection';
import * as price from './lib/price';
import { clearTokens, saveTokens } from './lib/session';
import { storage } from './lib/storage';
import { setSearch } from './search/store';
import { card, CATEGORIES, LOCATIONS } from './test/listings';
import { photosOnScreen, renderApp, setDirection } from './test/render';

const { en } = APP_MESSAGES;
interface Options {
  query?: Record<string, unknown>;
  body?: unknown;
  path?: unknown;
}
const request = jest.spyOn(api, 'request') as unknown as jest.Mock<
  Promise<unknown>,
  [string, Options?]
>;

const page = (from: number, count: number, nextCursor: string | null = null) => ({
  listings: Array.from({ length: count }, (_, i) => card(from + i)),
  nextCursor,
  total: count,
  facets: null,
  degraded: false,
});
const FACETS = {
  categories: [
    { value: 'c-phones', count: 7 },
    { value: 'c-smart', count: 7 },
  ],
  cities: [{ value: 'p-mogadishu', count: 7 }],
  districts: [{ value: 'd-hodan', count: 4 }],
  conditions: [{ value: 'good', count: 3 }],
  price: { min: 500, max: 20_000 },
  attributes: { brand: [{ value: 'samsung', count: 5 }], battery: [{ value: '88', count: 2 }] },
};

let listings: (query: Record<string, unknown>) => Promise<unknown>;
const answers: Record<string, unknown> = {};

beforeEach(async () => {
  jest.clearAllMocks();
  setDirection('ltr');
  storage.clearAll();
  storage.set('onboarded', true);
  setSearch(null);
  storage.remove('recent-searches');
  await clearTokens();
  for (const key of Object.keys(answers)) Reflect.deleteProperty(answers, key);
  answers['GET /v1/categories'] = CATEGORIES;
  answers['GET /v1/locations'] = LOCATIONS;
  listings = () => Promise.resolve(page(1, 2));
  request.mockImplementation((operation, options) =>
    operation === 'GET /v1/listings'
      ? listings(options?.query ?? {})
      : Promise.resolve(answers[operation]),
  );
});
afterEach(() => {
  onlineManager.setOnline(true);
  noteAnswer(0);
});

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const searches = () =>
  request.mock.calls
    .filter(([name, options]) => name === 'GET /v1/listings' && options?.query?.facets !== '1')
    .map(([, options]) => options?.query);

describe('home', () => {
  test('shows the city, its categories and its newest listings', async () => {
    await renderApp(<Home />, 'en');
    expect(await screen.findByRole('header', { name: 'Recent in Mogadishu' })).toBeOnTheScreen();
    const first = await screen.findByRole('button', { name: /^Tecno Spark 1, \$95, Hodan/ });
    expect(screen.getAllByText('3 hours ago')).toHaveLength(2);
    expect(searches()).toEqual([
      expect.objectContaining({ city: 'mogadishu', locale: 'en', fields: 'card', limit: 20 }),
    ]);
    await fireEvent.press(first);
    expect(router.push).toHaveBeenCalledWith(`/listing/${card(1).id}`);

    await press('Phones');
    expect(router.navigate).toHaveBeenCalledWith('/search');
  });

  test('a second page is added without drawing the first one again', async () => {
    const drawn = jest.spyOn(price, 'formatPrice');
    let sendSecond: () => void = () => undefined;
    listings = ({ cursor }) =>
      cursor
        ? new Promise((resolve) => {
            sendSecond = () => {
              // The last one of page 1 once more: it moved while we were reading.
              resolve(page(4, 4));
            };
          })
        : Promise.resolve(page(1, 4, 'next'));
    await renderApp(<Home />, 'en');
    await screen.findByText('Tecno Spark 4');
    // Everything around it has settled.
    await screen.findByRole('button', { name: 'Phones' });
    await waitFor(() => {
      expect(searches()).toHaveLength(2);
    });
    drawn.mockClear();
    await act(() => {
      sendSecond();
    });
    await screen.findByText('Tecno Spark 7');
    expect(screen.getAllByText('Tecno Spark 4')).toHaveLength(1);
    expect(searches().at(-1)).toMatchObject({ cursor: 'next' });
    // Three new cards, and nothing else.
    expect(drawn).toHaveBeenCalledTimes(3);
    drawn.mockRestore();
  });

  test('can be tried again after an error, and without internet does not load for ever', async () => {
    listings = () => Promise.reject(new Error('down'));
    await renderApp(<Home />, 'en');
    expect(await screen.findByText(en.mobile.feedFailed)).toBeOnTheScreen();
    listings = () => Promise.resolve(page(1, 0));
    await press(en.common.retry);
    expect(await screen.findByText(en.home.emptyTitle)).toBeOnTheScreen();
    await screen.unmount();

    onlineManager.setOnline(false);
    await renderApp(<Home />, 'en');
    expect(screen.getByText(en.mobile.feedFailed)).toBeOnTheScreen();
  });
});

describe('low-data mode', () => {
  const sources = () => photosOnScreen();
  const loaded = () => JSON.stringify(sources()).match(/media\.test\/\d+/g) ?? [];

  test('is offered after slow answers, and then photos wait for a tap', async () => {
    await renderApp(<Home />, 'en');
    await screen.findByText('Tecno Spark 2');
    expect(screen.queryByText(en.mobile.slowTitle)).toBeNull();
    await act(() => {
      for (let i = 0; i < 3; i++) noteAnswer(5000);
    });
    await press(en.mobile.turnOn);
    expect(screen.queryByText(en.mobile.slowTitle)).toBeNull();
    expect(loaded()).toEqual([]);

    await press('Show photo: Tecno Spark 1');
    expect(new Set(loaded())).toEqual(new Set(['media.test/1']));
    expect(router.push).not.toHaveBeenCalled();
  });

  test('"not now" counts for good', async () => {
    await act(() => {
      for (let i = 0; i < 3; i++) noteAnswer(5000);
    });
    await renderApp(<Home />, 'en');
    await press(en.mobile.later);
    await screen.unmount();
    await renderApp(<Home />, 'en');
    expect(screen.queryByText(en.mobile.slowTitle)).toBeNull();
  });
});

describe('search', () => {
  const searchFor = async (words: string) => {
    await fireEvent.changeText(screen.getByTestId('search'), words);
    await fireEvent(screen.getByTestId('search'), 'submitEditing');
  };

  test('starts in the city, and remembers the words', async () => {
    await renderApp(<Search />, 'en');
    await searchFor('  galaxy   a14 ');
    expect(await screen.findByText('2 results')).toBeOnTheScreen();
    expect(searches()).toEqual([expect.objectContaining({ q: 'galaxy a14', city: 'mogadishu' })]);

    await press(en.search.clear);
    await press('galaxy a14');
    expect(screen.getByTestId('search')).toHaveProp('value', 'galaxy a14');
    await press(en.search.clear);
    await press(en.mobile.forget);
    expect(screen.queryByText('galaxy a14')).toBeNull();
  });

  test('the filter sheet: counts, attributes of the category, and nothing before "show"', async () => {
    listings = ({ facets }) =>
      Promise.resolve(facets === '1' ? { ...page(1, 1), total: 7, facets: FACETS } : page(1, 2));
    await renderApp(<Search />, 'en');
    await searchFor('galaxy');
    await screen.findByRole('button', { name: 'Filters (1)' });
    await press('Filters (1)');
    expect(await screen.findByRole('checkbox', { name: 'Hodan, 4' })).toBeOnTheScreen();
    // Nothing for sale there.
    expect(screen.queryByTestId('filter-district-karaan')).toBeNull();
    expect(screen.queryByText('Brand')).toBeNull();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Phones, 7' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Good, 3' }));
    await fireEvent.press(screen.getByTestId('sort-price_asc'));
    await fireEvent.changeText(screen.getByTestId('price-min'), '300');
    await fireEvent.changeText(screen.getByTestId('price-max'), '12.5');
    expect(searches()).toHaveLength(1);

    await press('Show 7 results');
    await waitFor(() => {
      expect(searches()).toHaveLength(2);
    });
    expect(searches()[1]).toMatchObject({
      q: 'galaxy',
      city: 'mogadishu',
      category: 'phones',
      condition: 'good',
      sort: 'price_asc',
      // Typed the wrong way around.
      price_min: 1250,
      price_max: 30_000,
    });
    expect(screen.queryByTestId('apply')).toBeNull();
    await press('Remove: from $12.50');
    await waitFor(() => {
      expect(searches()).toHaveLength(3);
    });
    expect(searches()[2]).not.toHaveProperty('price_min');
  });

  test('a category brings its own filters', async () => {
    listings = ({ facets }) =>
      Promise.resolve(facets === '1' ? { ...page(1, 1), total: 7, facets: FACETS } : page(1, 2));
    setSearch({
      q: '',
      category: 'phones',
      city: null,
      district: null,
      priceMin: null,
      priceMax: null,
      conditions: [],
      attrs: {},
      sort: null,
    });
    await renderApp(<Search />, 'en');
    await screen.findByText('2 results');
    await screen.findByRole('button', { name: 'Filters (1)' });
    await press('Filters (1)');
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Samsung, 5' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: '88 %, 2' }));
    await fireEvent.press(screen.getByTestId('apply'));
    await waitFor(() => {
      expect(searches().at(-1)).toMatchObject({ attrs: { brand: 'samsung', battery: '88' } });
    });
  });

  test('saving needs an account, and the saved search can be opened again', async () => {
    const rendered = await renderApp(<Search />, 'en');
    await searchFor('galaxy');
    await press(en.mobile.saveSearch);
    expect(router.push).toHaveBeenCalledWith('/login');
    await rendered.unmount();

    await saveTokens({ accessToken: 'a', refreshToken: 'r' });
    answers['GET /v1/saved-searches'] = {
      savedSearches: [
        { id: 's', query: { q: 'galaxy', city: 'mogadishu' }, notify: true, createdAt: '' },
      ],
    };
    await renderApp(<Search />, 'en');
    await press(en.mobile.saveSearch);
    expect(await screen.findByText(en.mobile.searchSaved)).toBeOnTheScreen();
    expect(request).toHaveBeenCalledWith('POST /v1/saved-searches', {
      body: { query: { q: 'galaxy', city: 'mogadishu' } },
    });
    await press(en.search.clear);
    await screen.findByText(en.mobile.savedSearches);
    await press('galaxy · Mogadishu');
    expect(screen.getByTestId('search')).toHaveProp('value', 'galaxy');
    await press(en.search.clear);
    await press('Remove: galaxy · Mogadishu');
    expect(request).toHaveBeenCalledWith('DELETE /v1/saved-searches/{id}', { path: { id: 's' } });
  });
});

describe('saved listings', () => {
  test('need an account', async () => {
    await renderApp(<Favorites />, 'en');
    await press(en.login.title);
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  test('say what has been sold', async () => {
    await saveTokens({ accessToken: 'a', refreshToken: 'r' });
    answers['GET /v1/me/favorites'] = {
      listings: [
        { ...card(1), status: 'sold', favoritedAt: '' },
        { ...card(2), status: 'active', favoritedAt: '' },
      ],
      nextCursor: null,
    };
    await renderApp(<Favorites />, 'en');
    expect(await screen.findByRole('button', { name: /^Sold, Tecno Spark 1/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Tecno Spark 2/ })).toBeOnTheScreen();
  });
});

test.each(LOCALES)('home and search are translated: %s', async (locale) => {
  const { home, nav } = APP_MESSAGES[locale];
  await renderApp(<Home />, locale);
  expect(await screen.findByText('Tecno Spark 1')).toBeOnTheScreen();
  expect(screen.getByText(home.recent.replace('{city}', 'Mogadishu'))).toBeOnTheScreen();
  expect(screen.getByText(nav.searchPlaceholder)).toBeOnTheScreen();
});
