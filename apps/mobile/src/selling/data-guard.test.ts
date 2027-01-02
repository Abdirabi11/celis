import type { SellPhoto } from '@celis/selling/machine';

import { DataGuard } from './data-guard';

const photo = (megabytes: number | null): SellPhoto => ({
  id: String(megabytes),
  status: megabytes === null ? 'preparing' : 'queued',
  progress: 0,
  blob: megabytes === null ? null : { type: 'image/webp', size: megabytes * 1_000_000 },
  sha256: null,
  originalBytes: null,
  mediaId: null,
  url: null,
  error: null,
});

function setUp(photos: SellPhoto[], isSaving = true) {
  const now = { photos, isSaving, isAllowed: false };
  const guard = new DataGuard({
    isSaving: () => now.isSaving,
    photos: () => now.photos,
    isAllowed: () => now.isAllowed,
    allow: () => {
      now.isAllowed = true;
    },
  });
  const passed = jest.fn();
  const controller = new AbortController();
  void guard.pass(controller.signal).then(passed);
  const settle = async () => {
    guard.look();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { guard, now, passed, controller, settle };
}

test('asks nothing on Wi-Fi, without low-data mode, or for up to 3 MB', async () => {
  for (const { passed, guard, settle } of [
    setUp([photo(9)], false),
    setUp([photo(1.5), photo(1.5)]),
  ]) {
    await settle();
    expect(passed).toHaveBeenCalled();
    expect(guard.getState()).toEqual({ status: 'nothing' });
  }
});

test('waits until all sizes are known, then asks once for all', async () => {
  const { guard, now, passed, settle } = setUp([photo(2), photo(null)]);
  await settle();
  expect(passed).not.toHaveBeenCalled();
  expect(guard.getState()).toEqual({ status: 'nothing' });
  now.photos = [photo(2), photo(1.5)];
  await settle();
  expect(guard.getState()).toEqual({ status: 'asking', bytes: 3_500_000 });
  expect(passed).not.toHaveBeenCalled();
  guard.allow();
  await settle();
  expect(passed).toHaveBeenCalled();
  expect(guard.getState()).toEqual({ status: 'nothing' });
});

test('"wait for Wi-Fi" goes on by itself when Wi-Fi is there', async () => {
  const { guard, now, passed, settle } = setUp([photo(4)]);
  await settle();
  guard.waitForWifi();
  expect(guard.getState()).toEqual({ status: 'wifi', bytes: 4_000_000 });
  await settle();
  expect(passed).not.toHaveBeenCalled();
  now.isSaving = false;
  await settle();
  expect(passed).toHaveBeenCalled();
});

test('the question goes away with the photos', async () => {
  const { guard, controller, settle } = setUp([photo(4)]);
  await settle();
  expect(guard.getState().status).toBe('asking');
  controller.abort();
  await settle();
  expect(guard.getState()).toEqual({ status: 'nothing' });
});
