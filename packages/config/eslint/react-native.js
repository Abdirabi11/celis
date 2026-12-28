import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { base } from './base.js';

/**
 * ESLint config for the React Native / Expo app (mobile).
 *
 * @param {{ tsconfigRootDir: string }} options
 */
export function reactNative(options) {
  return defineConfig(base(options), reactHooks.configs.flat.recommended, {
    languageOptions: {
      globals: { ...globals.es2023, __DEV__: 'readonly' },
    },
  });
}
