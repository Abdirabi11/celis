import type * as Crypto from 'node:crypto';
import type * as React from 'react';

// The phone's own parts do not exist in Jest. MMKV brings its own stand-in, but still asks for Nitro.
jest.mock('react-native-nitro-modules', () => ({ NitroModules: {} }));

const mockSecure = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((key: string) => Promise.resolve(mockSecure.get(key) ?? null)),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockSecure.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    mockSecure.delete(key);
    return Promise.resolve();
  }),
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => jest.requireActual<typeof Crypto>('node:crypto').randomUUID()),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: (_algorithm: string, bytes: Uint8Array) => {
    const { createHash } = jest.requireActual<typeof Crypto>('node:crypto');
    return Promise.resolve(new Uint8Array(createHash('sha256').update(bytes).digest()).buffer);
  },
}));

jest.mock('expo-file-system', () => jest.requireActual<object>('./phone-files'));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { WEBP: 'webp', JPEG: 'jpeg' },
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: jest.fn(() => Promise.resolve(null)),
}));

const mockNetwork = { type: 'WIFI', isConnected: true, isInternetReachable: true };
jest.mock('expo-network', () => ({
  NetworkStateType: { CELLULAR: 'CELLULAR', WIFI: 'WIFI', UNKNOWN: 'UNKNOWN' },
  getNetworkStateAsync: jest.fn(() => Promise.resolve(mockNetwork)),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'so' }]),
}));

jest.mock('expo', () => ({
  ...jest.requireActual<object>('expo'),
  reloadAppAsync: jest.fn(() => Promise.resolve()),
}));

const mockReact = () => jest.requireActual<typeof React>('react');

// Screens are tested one at a time; where they lead is checked on `router`.
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  usePathname: jest.fn(() => '/'),
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
  Redirect: () => null,
  // A screen in a test is always the one in front.
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    mockReact().useEffect(effect, [effect]);
  },
}));

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

beforeEach(() => {
  mockSecure.clear();
});
