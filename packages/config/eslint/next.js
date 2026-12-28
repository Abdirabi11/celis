import nextPlugin from '@next/eslint-plugin-next';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { base } from './base.js';

/**
 * ESLint config for Next.js apps (web, admin).
 *
 * @param {{ tsconfigRootDir: string }} options
 */
export function next(options) {
  return defineConfig(
    base(options),
    reactHooks.configs.flat.recommended,
    nextPlugin.configs['core-web-vitals'],
    {
      languageOptions: { globals: { ...globals.browser, ...globals.node } },
      settings: { next: { rootDir: options.tsconfigRootDir } },
    },
  );
}
