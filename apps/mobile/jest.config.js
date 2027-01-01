/** Packages published as untranspiled code; `.pnpm/` is pnpm's folder in front of each. */
const TRANSPILE = [
  '(jest-)?react-native',
  '@react-native',
  '@react-native-community',
  'expo',
  'expo-.*',
  '@expo',
  '@shopify\\+flash-list',
  '@shopify/flash-list',
  'standard-navigation',
  'use-intl',
  'intl-messageformat',
  '@formatjs',
  'icu-minify',
  'nitro-core',
].join('|');

/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['@shopify/flash-list/jestSetup', './src/test/setup.ts'],
  transformIgnorePatterns: [
    `node_modules/(?!\\.pnpm/)(?!(${TRANSPILE}))`,
    `node_modules/\\.pnpm/(?!(${TRANSPILE.replaceAll('/', '\\+')}))`,
  ],
  // With an empty cache the first render compiles half of React Native.
  testTimeout: 30_000,
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/android/', '/ios/'],
};
