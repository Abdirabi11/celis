import type * as DeviceId from './device-id';
import type * as Session from './session';
import type * as SecureStore from 'expo-secure-store';

/** As after a new start of the app: nothing in memory, the phone's storage is still there. */
function startApp() {
  let parts!: {
    store: jest.Mocked<typeof SecureStore>;
    device: typeof DeviceId;
    session: typeof Session;
  };
  jest.isolateModules(() => {
    parts = {
      store: jest.requireMock('expo-secure-store'),
      device: jest.requireActual('./device-id'),
      session: jest.requireActual('./session'),
    };
  });
  return parts;
}

test('the device ID is made once per installation, also for requests at the same moment', async () => {
  const first = startApp().device;
  const [one, two] = await Promise.all([first.getDeviceId(), first.getDeviceId()]);
  expect(one).toBe(two);
  await expect(startApp().device.getDeviceId()).resolves.toBe(one);
});

test('a failed read never makes a new device ID', async () => {
  const { store, device } = startApp();
  store.getItemAsync.mockRejectedValueOnce(new Error('locked'));
  await expect(device.getDeviceId()).rejects.toThrow('locked');
  expect(store.setItemAsync).not.toHaveBeenCalled();
  await expect(device.getDeviceId()).resolves.toBeTruthy();
});

test('the session is there after a new start, and broken data means signed out', async () => {
  const tokens = { accessToken: 'a', refreshToken: 'r' };
  await startApp().session.saveTokens(tokens);

  const next = startApp();
  expect(next.session.getSessionStatus()).toBe('loading');
  await expect(next.session.getTokens()).resolves.toEqual(tokens);
  expect(next.session.getSessionStatus()).toBe('signedIn');

  await next.store.setItemAsync('celis.session', '{broken');
  await expect(startApp().session.getTokens()).resolves.toBeNull();
});
