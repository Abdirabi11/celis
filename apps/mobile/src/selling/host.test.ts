import { waitFor } from '@testing-library/react-native';
import { getPendingResultAsync, launchImageLibraryAsync } from 'expo-image-picker';

import type { Schemas } from '@celis/api-client';
import { makeCatalog, toSellData } from '@celis/selling/catalog';
import type { SellPhoto } from '@celis/selling/machine';
import { toServerListing } from '@celis/selling/start';

import { storage } from '../lib/storage';
import { idOf } from '../test/listings';
import { disk, network } from '../test/phone-files';
import {
  CATEGORIES,
  chosenPhoto,
  connectTo,
  filesLeft,
  freezePhone,
  LOCATIONS,
  makeCompressor,
  makeServer,
  uuidOf,
} from '../test/selling';

import { draftsOf, forgetDrafts, tidyFiles } from './drafts';
import { SellingHost } from './host';
import { pickPhotos, takePendingPhotos } from './pick';

import type { OpenDraft } from './host';

const data = toSellData(
  CATEGORIES.categories,
  LOCATIONS.regions.flatMap(({ cities }) => cities),
);
const catalog = makeCatalog(data.categories, data.cities);
const onPublished = jest.fn();
const hosts: SellingHost[] = [];

function startApp(userId = 'user-1') {
  tidyFiles();
  const host = new SellingHost({
    userId,
    cityId: uuidOf('p-mogadishu'),
    catalog: () => catalog,
    onPublished,
  });
  hosts.push(host);
  host.resumeAll();
  return host;
}

/** Android ends the app: nothing of it runs on, and nothing is tidied up. */
function killApp(host: SellingHost) {
  const phone = freezePhone();
  host.close();
  phone.restore();
}

const pick = async (draft: OpenDraft, count: number) => {
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false,
    assets: Array.from({ length: count }, () => chosenPhoto()),
  } as never);
  await pickPhotos('library', draft);
};
const FORM = {
  title: 'Samsung TV 40 inch',
  description: 'Used for one year, works very well.',
  price: '120',
  condition: 'good' as const,
};
function fillIn({ controller }: OpenDraft) {
  controller.dispatch({ type: 'categoryChosen', id: uuidOf('c-tv') });
  controller.dispatch({ type: 'changed', change: FORM });
}
const photosOf = (draft: OpenDraft | undefined) => draft?.controller.getState().photos ?? [];
const statuses = (draft: OpenDraft | undefined) => photosOf(draft).map(({ status }) => status);
const publishing = (draft: OpenDraft | undefined) => draft?.controller.getState().publishing;

/** PUTs that go on until the test lets them. */
function slowStorage() {
  const waiting: (() => void)[] = [];
  let most = 0;
  let now = 0;
  network.upload = (_url, _bytes, { signal }) =>
    new Promise((resolve, reject) => {
      most = Math.max(most, ++now);
      const end = (finish: () => void) => () => {
        now--;
        finish();
      };
      waiting.push(
        end(() => {
          resolve(200);
        }),
      );
      signal?.addEventListener(
        'abort',
        end(() => {
          reject(new Error('aborted'));
        }),
      );
    });
  return { waiting, most: () => most };
}

let server: ReturnType<typeof makeServer>;
beforeEach(() => {
  jest.clearAllMocks();
  disk.clear();
  storage.clearAll();
  connectTo('WIFI');
  makeCompressor();
  server = makeServer();
});
afterEach(() => {
  for (const host of hosts.splice(0)) host.close();
});

test('killed in the middle of the upload, the listing is finished after the next start', async () => {
  const first = startApp();
  const draft = first.startNew();
  const slow = slowStorage();
  await pick(draft, 3);
  fillIn(draft);
  draft.controller.dispatch({ type: 'publishAsked' });
  await waitFor(() => {
    expect(slow.waiting).toHaveLength(3);
  });
  // One has arrived, two are on their way.
  slow.waiting[0]?.();
  await waitFor(() => {
    expect(statuses(draft)).toEqual(['ready', 'uploading', 'uploading']);
  });
  expect(publishing(draft)).toMatchObject({ status: 'waiting', reason: 'photos' });
  draft.controller.flush();
  killApp(first);
  expect(server.calls('POST /v1/listings/{id}/publish')).toHaveLength(0);

  network.upload = () => Promise.resolve(200);
  const compress = makeCompressor();
  compress.mockClear();
  const second = startApp();
  await waitFor(() => {
    expect(publishing(second.newDraft())).toMatchObject({ status: 'done' });
  });
  // Nothing was made smaller again, and no photo or listing exists twice.
  expect(compress).not.toHaveBeenCalled();
  expect(server.media.size).toBe(3);
  expect([...server.listings.values()]).toMatchObject([{ status: 'active', title: FORM.title }]);
  expect(onPublished).toHaveBeenCalledTimes(1);
  // And nothing stays behind on the phone.
  await waitFor(() => {
    expect(filesLeft()).toEqual([]);
  });
  expect(draftsOf('user-1')).toEqual([]);
});

test('killed before the photos were made smaller, they are made smaller after the next start', async () => {
  makeCompressor().mockImplementation(
    () => ({ renderAsync: () => new Promise(() => undefined) }) as never,
  );
  const first = startApp();
  const draft = first.startNew();
  await pick(draft, 2);
  fillIn(draft);
  draft.controller.dispatch({ type: 'publishAsked' });
  draft.controller.flush();
  expect(statuses(draft)).toEqual(['preparing', 'preparing']);
  killApp(first);

  makeCompressor();
  const second = startApp();
  await waitFor(() => {
    expect(publishing(second.newDraft())).toMatchObject({ status: 'done' });
  });
  expect(server.media.size).toBe(2);
});

test('killed without an answer to the first save, no second listing appears', async () => {
  const first = startApp();
  const draft = first.startNew();
  await pick(draft, 1);
  fillIn(draft);
  await waitFor(() => {
    expect(statuses(draft)).toEqual(['ready']);
  });
  const answer = server.request.getMockImplementation();
  // The API has it, but the phone never hears of it.
  server.request.mockImplementation(async (operation, options) => {
    const result = await answer?.(operation, options);
    return operation === 'POST /v1/listings' ? new Promise(() => undefined) : result;
  });
  draft.controller.dispatch({ type: 'publishAsked' });
  await waitFor(() => {
    expect(server.listings.size).toBe(1);
  });
  killApp(first);

  server.request.mockImplementation(answer);
  const second = startApp();
  await waitFor(() => {
    expect(publishing(second.newDraft())).toMatchObject({ status: 'done' });
  });
  expect(server.listings.size).toBe(1);
});

test('"publish" without internet is sent when it is back', async () => {
  const host = startApp();
  const draft = host.startNew();
  server.isOnline = false;
  await pick(draft, 1);
  fillIn(draft);
  draft.controller.dispatch({ type: 'publishAsked' });
  await waitFor(() => {
    expect(statuses(draft)).toEqual(['waiting']);
  });
  server.isOnline = true;
  host.wake();
  await waitFor(() => {
    expect(publishing(draft)).toMatchObject({ status: 'done' });
  });
});

test('at most two photos at once on mobile data', async () => {
  connectTo('CELLULAR');
  const slow = slowStorage();
  const draft = startApp().startNew();
  await pick(draft, 5);
  const finishAll = async () => {
    for (let done = 0; done < 5; done++) {
      await waitFor(() => {
        expect(slow.waiting.length).toBeGreaterThan(done);
      });
      slow.waiting[done]?.();
    }
  };
  await finishAll();
  await waitFor(() => {
    expect(statuses(draft)).toEqual(Array(5).fill('ready'));
  });
  expect(slow.most()).toBe(2);
});

test('two drafts together do not send more either', async () => {
  connectTo('CELLULAR');
  const slow = slowStorage();
  const host = startApp();
  const first = host.startNew();
  server.save(idOf(7), { status: 'draft' });
  const second = host.start({
    kind: 'draft',
    listing: toServerListing(server.listings.get(idOf(7)) as Schemas['ListingDetail']),
  });
  await pick(first, 2);
  await pick(second, 2);
  for (let done = 0; done < 4; done++) {
    await waitFor(() => {
      expect(slow.waiting.length).toBeGreaterThan(done);
    });
    slow.waiting[done]?.();
  }
  await waitFor(() => {
    expect(server.calls('POST /v1/media/{id}/complete')).toHaveLength(4);
  });
  expect(slow.most()).toBe(2);
});

test('low-data mode asks before more than 3 MB leave on mobile data, also after a restart', async () => {
  connectTo('CELLULAR');
  storage.set('low-data', true);
  makeCompressor(() => 390_000);
  const first = startApp();
  const draft = first.startNew();
  await pick(draft, 8);
  await waitFor(() => {
    expect(draft.guard.getState()).toEqual({ status: 'asking', bytes: 3_120_000 });
  });
  expect(server.media.size).toBe(0);
  draft.controller.flush();
  killApp(first);

  const second = startApp();
  const again = second.newDraft();
  await waitFor(() => {
    expect(again?.guard.getState().status).toBe('asking');
  });
  again?.guard.allow();
  await waitFor(() => {
    expect(statuses(again)).toEqual(Array(8).fill('ready'));
  });
});

test('Wi-Fi answers the question', async () => {
  connectTo('CELLULAR');
  storage.set('low-data', true);
  makeCompressor(() => 390_000);
  const host = startApp();
  const draft = host.startNew();
  await pick(draft, 8);
  await waitFor(() => {
    expect(draft.guard.getState().status).toBe('asking');
  });
  connectTo('WIFI');
  host.look();
  await waitFor(() => {
    expect(statuses(draft)).toEqual(Array(8).fill('ready'));
  });
});

test('a photo is deleted from the phone when it is removed from the draft', async () => {
  const draft = startApp().startNew();
  await pick(draft, 2);
  await waitFor(() => {
    expect(statuses(draft)).toEqual(['ready', 'ready']);
  });
  draft.controller.flush();
  expect(filesLeft()).toHaveLength(2);
  draft.controller.removePhoto((photosOf(draft)[0] as SellPhoto).id);
  draft.controller.flush();
  expect(filesLeft()).toHaveLength(1);
});

test('the photo from a camera that had pushed the app out is not lost', async () => {
  const first = startApp();
  storage.set('picking-for', first.startNew().key);
  killApp(first);
  jest
    .mocked(getPendingResultAsync)
    .mockResolvedValueOnce({ canceled: false, assets: [chosenPhoto()] } as never);
  const second = startApp();
  await takePendingPhotos(second);
  expect(photosOf(second.newDraft())).toHaveLength(1);
  // Only once.
  await takePendingPhotos(second);
  expect(photosOf(second.newDraft())).toHaveLength(1);
});

test('people who share a phone do not see each other’s drafts', async () => {
  const first = startApp('user-1');
  const draft = first.startNew();
  await pick(draft, 1);
  fillIn(draft);
  first.close();
  const other = startApp('user-2');
  expect(other.newDraft()).toBeUndefined();
  expect(filesLeft()).not.toEqual([]);
  other.close();
  expect(startApp('user-1').newDraft()?.controller.getState().form.title).toBe(FORM.title);
});

test('a deleted account leaves nothing, even if its draft is still open', async () => {
  const host = startApp('user-3');
  const draft = host.startNew();
  await pick(draft, 1);
  fillIn(draft);
  draft.controller.flush();
  forgetDrafts('user-3');
  host.close();
  expect(draftsOf('user-3')).toEqual([]);
  expect(filesLeft()).toEqual([]);
});

test('files that no draft has are deleted at the start, and a broken draft does no harm', () => {
  disk.set('file:///documents/selling/old.webp', new Uint8Array(1));
  storage.set('draft:user-1/new', '{"broken');
  expect(startApp().newDraft()).toBeUndefined();
  expect(filesLeft()).toEqual([]);
});
