import { afterEach, describe, expect, it, vi } from 'vitest';

import { SellController } from './controller.js';
import { UploadError, PostError, UnreadablePhotoError } from './errors.js';
import { EMPTY_DRAFT } from './machine.js';
import { Pauses } from './pause.js';
import { catalog, goodDraft, goodForm, id, PHONES, photo } from './testing.js';

import type { ListingState, MediaState, SellingApi } from './api.js';
import type { SellCatalog } from './catalog.js';
import type { ControllerOptions } from './controller.js';
import type { Draft } from './machine.js';
import type { PhotoFile } from './photos.js';
import type { StoredDraft } from './store.js';

const LISTING = id(50);
const listing = (change: Partial<ListingState> = {}): ListingState => ({
  id: LISTING,
  status: 'draft',
  title: goodForm.title,
  updatedAt: '2026-12-31T10:00:00.000Z',
  rejectionReason: null,
  ...change,
});
const media = (mediaId: string, change: Partial<MediaState> = {}): MediaState => ({
  id: mediaId,
  status: 'ready',
  rejectionReason: null,
  url: `https://media.test/${mediaId}`,
  ...change,
});
const offline = () => new PostError('SERVICE_UNAVAILABLE');

const textOf = (file: PhotoFile) => (file as File).text();

const controllers: SellController[] = [];
afterEach(() => {
  for (const controller of controllers.splice(0)) controller.close();
});

/** The controller with a pretended API, storage and browser. Pauses take no time. */
function open(
  draft: Draft,
  {
    catalog: used = catalog,
    keepAfterMs = 0,
    ...more
  }: { catalog?: SellCatalog } & Partial<ControllerOptions> = {},
) {
  // Like the API: the same photo gets the same upload again.
  const known = new Map(draft.photos.map(({ sha256, mediaId }) => [sha256, mediaId]));
  let announced = 0;
  const api = {
    create: vi.fn<SellingApi['create']>(() => Promise.resolve(listing())),
    update: vi.fn<SellingApi['update']>(() => Promise.resolve(listing())),
    publish: vi.fn<SellingApi['publish']>(() => Promise.resolve(listing({ status: 'active' }))),
    get: vi.fn<SellingApi['get']>(() => Promise.resolve(listing())),
    remove: vi.fn<SellingApi['remove']>(() => Promise.resolve()),
    uploadUrl: vi.fn<SellingApi['uploadUrl']>(({ sha256 }) =>
      Promise.resolve({
        mediaId: known.get(sha256) ?? id(200 + ++announced),
        status: 'uploading',
        uploadUrl: 'https://uploads.test/x',
        headers: {},
      }),
    ),
    put: vi.fn<SellingApi['put']>(() => Promise.resolve()),
    complete: vi.fn<SellingApi['complete']>((mediaId) => Promise.resolve(media(mediaId))),
    media: vi.fn<SellingApi['media']>((mediaId) => Promise.resolve(media(mediaId))),
  };
  const kept = new Map<string, StoredDraft>();
  const compress = vi.fn(async (file: PhotoFile) => ({ blob: file, sha256: await textOf(file) }));
  const onSignedOut = vi.fn();
  const onDuplicatePhoto = vi.fn();
  const controller = new SellController(draft, {
    api,
    store: {
      get: (key) => Promise.resolve(kept.get(key) ?? null),
      put: (stored) => Promise.resolve(void kept.set(stored.key, stored)),
      remove: (key) => Promise.resolve(void kept.delete(key)),
      list: () => Promise.resolve([...kept.values()]),
    },
    compressor: { compress, close: () => undefined },
    pauses: new Pauses(1, 1),
    catalog: used,
    storeKey: 'me/new',
    onSignedOut,
    onDuplicatePhoto,
    keepAfterMs,
    saveAfterMs: 0,
    ...more,
  });
  controllers.push(controller);
  const state = () => controller.getState();
  return { api, known, kept, compress, controller, state, onSignedOut, onDuplicatePhoto };
}
const fileOf = (name: string) => new File([name], `${name}.jpg`, { type: 'image/webp' });
const statusesOf = ({ state }: ReturnType<typeof open>) =>
  state().photos.map(({ status }) => status);

describe('photos', () => {
  it('sends at most three at once, and makes them smaller one by one', async () => {
    const flow = open(EMPTY_DRAFT);
    let [now, most, compressing, mostCompressing] = [0, 0, 0, 0];
    flow.compress.mockImplementation(async (file) => {
      mostCompressing = Math.max(mostCompressing, ++compressing);
      await Promise.resolve();
      compressing--;
      return { blob: file, sha256: await textOf(file) };
    });
    flow.api.put.mockImplementation(async (_ticket, _file, { onProgress }) => {
      most = Math.max(most, ++now);
      onProgress(0.5);
      await new Promise((resolve) => setTimeout(resolve, 5));
      now--;
    });
    flow.controller.addPhotos(Array.from({ length: 12 }, (_, i) => fileOf(`p${String(i)}`)));
    await vi.waitFor(() => {
      expect(statusesOf(flow)).toEqual(Array.from({ length: 10 }, () => 'ready'));
    });
    expect([most, mostCompressing]).toEqual([3, 1]);
    expect(flow.compress).toHaveBeenCalledTimes(10);
  });

  it('goes on by itself after the connection broke, wherever that was', async () => {
    const flow = open(EMPTY_DRAFT);
    flow.api.uploadUrl.mockRejectedValueOnce(offline());
    flow.api.put.mockRejectedValueOnce(new UploadError(null));
    // An address that has expired.
    flow.api.put.mockRejectedValueOnce(new UploadError(403));
    flow.api.complete.mockRejectedValueOnce(offline());
    flow.controller.addPhotos([fileOf('one')]);
    await vi.waitFor(() => {
      expect(statusesOf(flow)).toEqual(['ready']);
    });
    expect(flow.api.uploadUrl).toHaveBeenCalledTimes(5);
  });

  it('waits until the server has made its sizes; a refused photo can only be removed', async () => {
    const flow = open(EMPTY_DRAFT);
    flow.api.complete.mockImplementation((mediaId) =>
      Promise.resolve(media(mediaId, { status: 'processing', url: null })),
    );
    flow.api.media.mockImplementation((mediaId) =>
      Promise.resolve(media(mediaId, { status: 'rejected', rejectionReason: 'unsafe' })),
    );
    flow.controller.addPhotos([fileOf('one')]);
    await vi.waitFor(() => {
      expect(statusesOf(flow)).toEqual(['processing']);
    });
    flow.controller.wake();
    await vi.waitFor(() => {
      expect(flow.state().photos[0]).toMatchObject({ status: 'failed', error: 'unsafe' });
    });
  });

  it('says why a photo cannot be sent, and leaves out one that is there already', async () => {
    const flow = open(EMPTY_DRAFT);
    flow.compress.mockRejectedValueOnce(new UnreadablePhotoError());
    flow.api.uploadUrl.mockRejectedValueOnce(new PostError('RATE_LIMITED', 3600));
    flow.controller.addPhotos([fileOf('bad'), fileOf('two'), fileOf('two')]);
    await vi.waitFor(() => {
      expect(flow.state().photos.map(({ error }) => error)).toEqual(['unreadable', 'dailyLimit']);
    });
    expect(flow.onDuplicatePhoto).toHaveBeenCalledOnce();
  });
});

describe('on a phone, where chosen files stay', () => {
  it('a photo that was not made smaller yet goes on after the app was killed', async () => {
    const first = open(EMPTY_DRAFT, { keepsSources: true });
    first.compress.mockImplementation(() => new Promise(() => undefined));
    first.controller.addPhotos([fileOf('one')]);
    first.controller.dispatch({ type: 'changed', change: { price: '90' } });
    first.controller.flush();
    const kept = first.kept.get('me/new')?.draft;
    expect(kept?.photos).toMatchObject([{ status: 'preparing', source: { name: 'one.jpg' } }]);

    const second = open({ ...goodDraft, photos: kept?.photos ?? [], wantsPublish: true });
    second.controller.start();
    await vi.waitFor(() => {
      expect(second.state().publishing.status).toBe('done');
    });
    expect(second.compress).toHaveBeenCalledOnce();
    expect(second.state().photos[0]?.source).toBeNull();
  });

  it('sends two at once on mobile data, and nothing before the seller allows it', async () => {
    let allow: () => void = () => undefined;
    const allowed = new Promise<void>((resolve) => (allow = resolve));
    const flow = open(EMPTY_DRAFT, { maxParallel: () => 2, maySend: () => allowed });
    let [now, most] = [0, 0];
    flow.api.put.mockImplementation(async () => {
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 5));
      now--;
    });
    flow.controller.addPhotos(['1', '2', '3', '4', '5'].map(fileOf));
    await vi.waitFor(() => {
      expect(statusesOf(flow)).toEqual(Array.from({ length: 5 }, () => 'queued'));
    });
    expect(flow.api.uploadUrl).not.toHaveBeenCalled();
    allow();
    await vi.waitFor(() => {
      expect(statusesOf(flow)).toEqual(Array.from({ length: 5 }, () => 'ready'));
    });
    expect(most).toBe(2);
  });
});

describe('the draft', () => {
  it('is kept in the browser at once, and at the API when it is complete', async () => {
    const flow = open({ ...goodDraft, form: { ...goodForm, title: '' } });
    flow.controller.dispatch({ type: 'changed', change: { price: '90' } });
    await vi.waitFor(() => {
      expect(flow.kept.get('me/new')?.draft.form.price).toBe('90');
    });
    expect(flow.api.create).not.toHaveBeenCalled();
    flow.controller.dispatch({ type: 'changed', change: { title: goodForm.title } });
    await vi.waitFor(() => {
      expect(flow.state()).toMatchObject({ saving: 'saved', listingId: LISTING });
    });
    flow.controller.dispatch({ type: 'changed', change: { price: '80' } });
    await vi.waitFor(() => {
      expect(flow.api.update).toHaveBeenCalledWith(LISTING, { priceMinor: 8000 });
    });
  });

  it('is kept while somebody types without a pause', () => {
    vi.useFakeTimers();
    try {
      const flow = open(goodDraft, { keepAfterMs: 300 });
      for (const price of ['1', '12', '123', '1234']) {
        flow.controller.dispatch({ type: 'changed', change: { price } });
        vi.advanceTimersByTime(110);
      }
      expect(flow.kept.get('me/new')?.draft.form.price).toBe('123');
    } finally {
      vi.useRealTimers();
    }
  });

  it('repeats a first save without an answer with the same key and body, also after a crash', async () => {
    const first = open(goodDraft);
    first.api.create.mockRejectedValue(offline());
    first.controller.dispatch({ type: 'changed', change: { price: '90' } });
    await vi.waitFor(() => {
      expect(first.state().saving).toBe('offline');
    });
    first.controller.close();
    const kept = first.kept.get('me/new')?.draft;
    if (!kept) throw new Error('Nothing was kept');

    const second = open(kept);
    second.controller.start();
    second.controller.dispatch({ type: 'changed', change: { price: '70' } });
    await vi.waitFor(() => {
      expect(second.api.update).toHaveBeenCalledWith(LISTING, { priceMinor: 7000 });
    });
    expect(second.api.create.mock.calls).toEqual([first.api.create.mock.calls[0]]);
  });

  it('that is thrown away is gone everywhere', async () => {
    const flow = open({ ...goodDraft, listingId: LISTING });
    flow.controller.flush();
    expect(flow.kept.size).toBe(1);
    await flow.controller.discard();
    expect(flow.kept.size).toBe(0);
    expect(flow.api.remove).toHaveBeenCalledWith(LISTING);
    // The page or screen that closes afterwards does not bring it back.
    flow.controller.flush();
    flow.controller.close();
    expect(flow.kept.size).toBe(0);
  });
});

describe('publishing', () => {
  const publish = (flow: ReturnType<typeof open>) => {
    flow.controller.dispatch({ type: 'publishAsked' });
  };

  it('saves, publishes, and forgets the draft', async () => {
    const flow = open(goodDraft);
    publish(flow);
    await vi.waitFor(() => {
      expect(flow.state().publishing).toEqual({
        status: 'done',
        outcome: { id: LISTING, title: goodForm.title, status: 'active', rejectionReason: null },
      });
    });
    expect(flow.api.create.mock.calls[0]?.[1].mediaIds).toEqual([id(101), id(102)]);
    expect(flow.kept.size).toBe(0);
  });

  it('waits for photos and for the network, and needs no second tap', async () => {
    const flow = open({ ...goodDraft, photos: [photo(1)] });
    let arrive: () => void = () => undefined;
    flow.api.put.mockImplementation(() => new Promise((resolve) => (arrive = resolve)));
    flow.controller.addPhotos([fileOf('late')]);
    await vi.waitFor(() => {
      expect(flow.api.put).toHaveBeenCalled();
    });
    publish(flow);
    expect(flow.state().publishing).toEqual({ status: 'waiting', reason: 'photos' });
    flow.api.create.mockRejectedValueOnce(offline());
    // The answer got lost: publishing twice is safe.
    flow.api.publish.mockRejectedValueOnce(offline());
    arrive();
    await vi.waitFor(() => {
      expect(flow.state().publishing.status).toBe('done');
    });
    expect(flow.api.publish).toHaveBeenCalledTimes(2);
    expect(new Set(flow.api.create.mock.calls.map(([key]) => key)).size).toBe(1);
  });

  it('goes on after a reload', async () => {
    const flow = open({ ...goodDraft, wantsPublish: true });
    flow.controller.start();
    await vi.waitFor(() => {
      expect(flow.state().publishing.status).toBe('done');
    });
  });

  it('does not go on by itself with a photo less than the seller chose', () => {
    const flow = open({
      ...goodDraft,
      photos: [photo(1), photo(2, { status: 'preparing', blob: null, mediaId: null })],
      wantsPublish: true,
    });
    flow.controller.flush();
    expect(flow.kept.get('me/new')?.draft).toMatchObject({
      wantsPublish: false,
      photos: [{ id: 'photo-1' }],
    });
  });

  it('checks again after a reload: a category that is gone does not publish an old version', async () => {
    const flow = open(
      { ...goodDraft, listingId: LISTING, wantsPublish: true },
      {
        catalog: {
          ...catalog,
          category: (one) => (one === PHONES ? undefined : catalog.category(one)),
        },
      },
    );
    flow.controller.start();
    await vi.waitFor(() => {
      expect(flow.state()).toMatchObject({ step: 'category', wantsPublish: false });
    });
    expect(flow.api.publish).not.toHaveBeenCalled();
  });

  it('shows a refusal at its field, and a duplicate with the listing that is there', async () => {
    const flow = open(goodDraft);
    flow.api.publish.mockRejectedValueOnce(
      new PostError('VALIDATION_FAILED', undefined, [{ path: 'title', code: 'custom' }]),
    );
    publish(flow);
    await vi.waitFor(() => {
      expect(flow.state()).toMatchObject({
        step: 'details',
        problems: [{ field: 'title', rule: 'check' }],
      });
    });
    flow.api.publish.mockRejectedValueOnce(
      new PostError('DUPLICATE_LISTING', undefined, { existingListingId: id(7) }),
    );
    publish(flow);
    await vi.waitFor(() => {
      expect(flow.state().publishing).toEqual({
        status: 'failed',
        code: 'DUPLICATE_LISTING',
        existingListingId: id(7),
      });
    });
  });

  it('sends a photo again that the server has deleted meanwhile', async () => {
    const flow = open(goodDraft);
    flow.known.clear();
    flow.api.create.mockRejectedValueOnce(
      new PostError('VALIDATION_FAILED', undefined, [{ path: 'mediaIds.1', code: 'custom' }]),
    );
    publish(flow);
    await vi.waitFor(() => {
      expect(flow.state().publishing.status).toBe('done');
    });
    expect(flow.api.uploadUrl).toHaveBeenCalledOnce();
    expect(flow.api.create.mock.calls.at(-1)?.[1].mediaIds).toEqual([id(101), id(201)]);
  });

  it('keeps everything for after the sign-in', async () => {
    const flow = open(goodDraft);
    flow.api.create.mockRejectedValueOnce(new PostError('UNAUTHENTICATED'));
    publish(flow);
    await vi.waitFor(() => {
      expect(flow.onSignedOut).toHaveBeenCalled();
    });
    expect(flow.kept.get('me/new')?.draft).toMatchObject({ wantsPublish: true, form: goodForm });
  });
});

it('an online listing changes only when the seller says so, and is not published again', async () => {
  const probe = open(goodDraft);
  probe.controller.dispatch({ type: 'changed', change: { price: '96' } });
  await vi.waitFor(() => {
    expect(probe.state().saved).not.toBeNull();
  });
  const flow = open({ ...probe.state(), mode: 'edit' });
  flow.controller.dispatch({ type: 'changed', change: { price: '60' } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(flow.api.update).not.toHaveBeenCalled();
  flow.api.update.mockResolvedValueOnce(listing({ status: 'active' }));
  flow.controller.dispatch({ type: 'publishAsked' });
  await vi.waitFor(() => {
    expect(flow.state().publishing.status).toBe('done');
  });
  expect(flow.api.update).toHaveBeenCalledExactlyOnceWith(LISTING, { priceMinor: 6000 });
  expect(flow.api.publish).not.toHaveBeenCalled();
});
