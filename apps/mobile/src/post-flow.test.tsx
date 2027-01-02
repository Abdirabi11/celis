import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { BackHandler } from 'react-native';

import { ApiError } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';
import { moderationReasonText } from '@celis/i18n/moderation';

import Post from './app/(tabs)/post';
import EditListing from './app/sell/[id]';
import { clearTokens, saveTokens } from './lib/session';
import { storage } from './lib/storage';
import { SellingRunner } from './selling/runner';
import { idOf } from './test/listings';
import { disk, network } from './test/phone-files';
import { renderApp, setDirection } from './test/render';
import { chosenPhoto, connectTo, makeCompressor, makeServer, ME, uuidOf } from './test/selling';

const { en } = APP_MESSAGES;
let server: ReturnType<typeof makeServer>;
let pressBack: () => boolean;

beforeEach(async () => {
  jest.clearAllMocks();
  setDirection('ltr');
  disk.clear();
  storage.clearAll();
  connectTo('WIFI');
  makeCompressor();
  server = makeServer();
  await saveTokens({ accessToken: 'a', refreshToken: 'r' });
  const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return {
      remove: () => {
        handlers.splice(handlers.indexOf(handler), 1);
      },
    };
  });
  pressBack = () => handlers.at(-1)?.({} as never) === true;
});

const open = async (locale: 'so' | 'en' | 'ar' = 'en') => {
  const view = await renderApp(
    <>
      <SellingRunner />
      <Post />
    </>,
    locale,
  );
  await screen.findByTestId('step-photos');
  return view;
};
const tap = (id: string) => fireEvent.press(screen.getByTestId(id));
const type = (id: string, text: string) => fireEvent.changeText(screen.getByTestId(id), text);
const back = async () => {
  let isHandled = false;
  await act(() => {
    isHandled = pressBack();
  });
  return isHandled;
};
async function addPhotos(count: number) {
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false,
    assets: Array.from({ length: count }, () => chosenPhoto()),
  } as never);
  await tap('choose-photos');
}

async function toReview() {
  await addPhotos(3);
  await waitFor(() => {
    expect(screen.getAllByTestId('photo-ready')).toHaveLength(3);
  });
  await tap('next');
  // Nothing to choose below this one: it leads on by itself.
  await tap('category-no-such-icon');
  await type('field-title', 'Samsung TV 40 inch');
  await type('field-description', 'Used for one year, works very well.');
  await tap('next');
  await type('field-price', '120');
  await tap('option-good');
  await tap('next');
  await tap('next');
  await tap('next');
  await screen.findByTestId('step-review');
}

test('from photos to a listing that is online', async () => {
  await open();
  await toReview();
  expect(screen.getByText('$120', { exact: false })).toBeOnTheScreen();
  await tap('publish');
  await screen.findByTestId('outcome-active');
  const [id, listing] = [...server.listings][0] ?? [];
  expect(listing).toMatchObject({ status: 'active', title: 'Samsung TV 40 inch' });
  const [, options] = server.calls('POST /v1/listings')[0] ?? [];
  expect(options?.body).toMatchObject({
    categoryId: uuidOf('c-tv'),
    priceMinor: 12_000,
    condition: 'good',
    // There is one city at launch, so nobody has to choose it.
    cityId: uuidOf('p-mogadishu'),
    contactPrefs: { call: true, whatsapp: true },
  });
  await tap('see-listing');
  expect(router.push).toHaveBeenCalledWith(`/listing/${String(id)}`);
  await tap('another');
  await screen.findByTestId('step-photos');
  expect(screen.queryByTestId('photo-ready')).toBeNull();
});

test.each([
  ['pending_review', en.sell.reviewTitle],
  ['rejected', moderationReasonText('counterfeit', 'en')],
] as const)('a listing that is %s says so', async (status, text) => {
  server.publishAs = status;
  await open();
  await toReview();
  await tap('publish');
  await screen.findByTestId(`outcome-${status}`);
  expect(screen.getByText(text)).toBeOnTheScreen();
});

test('refuses to go on while something is missing, in words', async () => {
  await open();
  await tap('next');
  expect(screen.getByText(en.sell.problems.photosNeeded)).toBeOnTheScreen();
  await addPhotos(1);
  expect(screen.queryByText(en.sell.problems.photosNeeded)).toBeNull();
  await tap('next');
  await tap('next');
  expect(screen.getByText(en.sell.problems.chooseCategory)).toBeOnTheScreen();
});

test('draws the fields of a category from its schema', async () => {
  // The category with fields takes listings itself here.
  server.request.mockImplementation(
    ((answer) => async (operation: string, options?: object) => {
      const result = await answer?.(operation, options);
      if (operation !== 'GET /v1/categories') return result;
      const { locale, categories } = result as { locale: string; categories: object[] };
      return { locale, categories: [{ ...categories[0], children: [] }] };
    })(server.request.getMockImplementation()),
  );
  await open();
  await addPhotos(1);
  await tap('next');
  await tap('category-smartphone');
  await tap('attributes.brand-samsung');
  await tap('attributes.dual_sim-false');
  await type('field-attributes.battery', 'many');
  await tap('next');
  expect(screen.getByText(en.sell.problems.wholeNumber)).toBeOnTheScreen();
  expect(screen.getByTestId('field-attributes.battery')).toHaveProp('keyboardType', 'number-pad');
  await type('field-attributes.battery', '٨٨');
  await type('field-title', 'Samsung Galaxy A14');
  await type('field-description', 'Used for one year, works very well.');
  await tap('next');
  await screen.findByTestId('step-price');
});

test('Android’s back button goes back one step at a time, and only then leaves', async () => {
  await open();
  expect(await back()).toBe(false);
  await addPhotos(1);
  await tap('next');
  await tap('category-smartphone');
  expect(screen.getByTestId('all-categories')).toBeOnTheScreen();
  // Out of the group first.
  expect(await back()).toBe(true);
  expect(screen.queryByTestId('all-categories')).toBeNull();
  await tap('category-no-such-icon');
  await type('field-title', 'Half a title');
  expect(await back()).toBe(true);
  expect(screen.getByTestId('step-category')).toBeOnTheScreen();
  expect(await back()).toBe(true);
  expect(screen.getByTestId('step-photos')).toBeOnTheScreen();
  expect(await back()).toBe(false);
});

test('leaves while it is being sent, and nothing typed is lost after a restart', async () => {
  const view = await open();
  await addPhotos(1);
  await tap('next');
  await tap('category-no-such-icon');
  await type('field-title', 'Samsung TV 40 inch');
  await view.unmount();

  await renderApp(
    <>
      <SellingRunner />
      <Post />
    </>,
    'en',
  );
  await screen.findByTestId('step-details');
  expect(screen.getByTestId('field-title')).toHaveProp('value', 'Samsung TV 40 inch');
  expect(screen.getByText(en.sell.resumed)).toBeOnTheScreen();
  // Or begin again.
  await tap('start-over');
  await tap('confirm-start-over');
  await screen.findByTestId('step-photos');
  expect(storage.getAllKeys().filter((key) => key.startsWith('draft'))).toEqual([]);
});

test('shows what it waits for, and "back" leaves without stopping it', async () => {
  let finish: () => void = () => undefined;
  network.upload = () =>
    new Promise((resolve) => {
      finish = () => {
        resolve(200);
      };
    });
  await open();
  await addPhotos(1);
  await screen.findByTestId('photo-uploading');
  await tap('next');
  await tap('category-no-such-icon');
  await type('field-title', 'Samsung TV 40 inch');
  await type('field-description', 'Used for one year, works very well.');
  await tap('next');
  await type('field-price', '120');
  await tap('option-good');
  for (let i = 0; i < 3; i++) await tap('next');
  await tap('publish');
  expect(await screen.findByText('Waiting for your photos: 0 of 1 are ready.')).toBeOnTheScreen();
  expect(await back()).toBe(false);
  await act(() => {
    finish();
  });
  await screen.findByTestId('outcome-active');
});

test('a listing that exists already offers to renew the old one', async () => {
  server.refusal = new ApiError(
    409,
    'DUPLICATE_LISTING',
    '',
    { existingListingId: idOf(9) },
    undefined,
    undefined,
  );
  await open();
  await toReview();
  await tap('publish');
  await screen.findByTestId('refusal');
  await fireEvent.press(screen.getByRole('button', { name: en.sell.renewInstead }));
  expect(router.push).toHaveBeenCalledWith(`/my-listings?listing=${idOf(9)}`);
});

test('the order of the photos can be changed, and the first one is the cover', async () => {
  await open();
  await addPhotos(3);
  await waitFor(() => {
    expect(screen.getAllByTestId('photo-ready')).toHaveLength(3);
  });
  const order = () =>
    screen.getAllByLabelText(/^Photo \d$/).map((node) => node.props.source as unknown);
  const [first, second, third] = order();
  await fireEvent.press(screen.getByLabelText('Use photo 3 as cover'));
  expect(order()).toEqual([third, first, second]);
  await fireEvent.press(screen.getByLabelText('Move photo 1 down'));
  expect(order()).toEqual([first, third, second]);
  await fireEvent.press(screen.getByLabelText('Remove photo 2'));
  expect(order()).toEqual([first, second]);
});

test('without permission for the camera, it says where to give it', async () => {
  jest.mocked(requestCameraPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);
  await open();
  await tap('take-photo');
  expect(await screen.findByText(en.mobile.cameraDenied)).toBeOnTheScreen();
  expect(launchCameraAsync).not.toHaveBeenCalled();
  jest
    .mocked(launchCameraAsync)
    .mockResolvedValueOnce({ canceled: false, assets: [chosenPhoto()] } as never);
  await tap('take-photo');
  await screen.findByTestId('photo-ready');
});

test('in low-data mode, many photos ask before they leave on mobile data', async () => {
  connectTo('CELLULAR');
  storage.set('low-data', true);
  makeCompressor(() => 390_000);
  await open();
  await addPhotos(8);
  await screen.findByTestId('data-question');
  expect(screen.getByText('Your photos are 3.1 MB.')).toBeOnTheScreen();
  await tap('wait-for-wifi');
  expect(screen.getByText(en.mobile.dataWaiting.replace('{size}', '3.1'))).toBeOnTheScreen();
  expect(server.media.size).toBe(0);
  await tap('send-on-data');
  await waitFor(() => {
    expect(screen.getAllByTestId('photo-ready')).toHaveLength(8);
  });
});

test('tells people who cannot sell why, before they begin', async () => {
  const view = await renderApp(<Post />, 'en');
  server.me = { ...ME, status: 'restricted' };
  await view.unmount();
  await renderApp(<Post />, 'en');
  expect(await screen.findByText(en.sell.restrictedTitle)).toBeOnTheScreen();
});

test('asks for a phone number, or to sign in', async () => {
  server.me = { ...ME, identities: [{ ...ME.identities[0], type: 'email' }] };
  await renderApp(<Post />, 'en');
  expect(await screen.findByText(en.sell.phoneTitle)).toBeOnTheScreen();
  await act(() => clearTokens());
  expect(screen.getByText(en.mobile.signInToSell)).toBeOnTheScreen();
});

describe('a listing that exists', () => {
  const LONG = 'Used for one year, works very well.';
  const edit = async (status: 'active' | 'draft' | 'rejected' | 'sold') => {
    server.save(idOf(5), { status, title: 'Old title here', description: LONG });
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: idOf(5) });
    await renderApp(
      <>
        <SellingRunner />
        <EditListing />
      </>,
      'en',
    );
  };

  test('online: changes one thing and sends only that', async () => {
    await edit('active');
    await screen.findByTestId('step-review');
    // From the review, "back" leaves it.
    expect(await back()).toBe(false);
    await tap('change-details');
    await type('field-title', 'A better title');
    await tap('next');
    await screen.findByTestId('step-review');
    expect(server.calls('PATCH /v1/listings/{id}')).toHaveLength(0);
    await tap('publish');
    await screen.findByTestId('outcome-active');
    expect(server.calls('PATCH /v1/listings/{id}')[0]?.[1]?.body).toEqual({
      title: 'A better title',
    });
  });

  test('refused: becomes a new one', async () => {
    await edit('rejected');
    await screen.findByTestId('step-review');
    await tap('publish');
    await screen.findByTestId('outcome-active');
    expect(server.calls('POST /v1/listings')).toHaveLength(1);
  });

  test('sold: cannot be changed', async () => {
    await edit('sold');
    expect(await screen.findByText(en.sell.lockedTitle)).toBeOnTheScreen();
  });
});

test.each(LOCALES)('every step in %s', async (locale) => {
  setDirection(locale === 'ar' ? 'rtl' : 'ltr');
  const { sell } = APP_MESSAGES[locale];
  await open(locale);
  expect(screen.getByText(sell.steps.photos)).toBeOnTheScreen();
  await toReview();
  for (const step of ['category', 'location', 'contact'] as const) {
    expect(screen.getByText(sell.steps[step])).toBeOnTheScreen();
  }
});
