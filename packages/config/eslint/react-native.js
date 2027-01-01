import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { base } from './base.js';
import { logicalStylesRule } from './logical-styles.js';

/**
 * ESLint config for the React Native / Expo app (mobile).
 *
 * @param {{ tsconfigRootDir: string }} options
 */
export function reactNative(options) {
  return defineConfig(
    // Written by `expo run:android` and `expo run:ios`.
    { ignores: ['android/**', 'ios/**', 'expo-env.d.ts'] },
    base(options),
    reactHooks.configs.flat.recommended,
    {
      languageOptions: {
        globals: { ...globals.es2023, __DEV__: 'readonly' },
      },
    },
    {
      // Metro's and Jest's configuration, read by Node as CommonJS.
      files: ['*.config.js'],
      rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
    {
      files: ['**/*.{ts,tsx}'],
      plugins: { 'celis-native': { rules: { 'logical-styles': logicalStylesRule } } },
      rules: { 'celis-native/logical-styles': 'error' },
    },
  );
}
