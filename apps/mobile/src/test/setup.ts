import type * as Crypto from 'node:crypto';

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
}));

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'so' }]),
}));

jest.mock('expo', () => ({
  ...jest.requireActual<object>('expo'),
  reloadAppAsync: jest.fn(() => Promise.resolve()),
}));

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
}));

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

beforeEach(() => {
  mockSecure.clear();
});
