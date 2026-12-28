import { defineConfig } from 'eslint/config';
import globals from 'globals';

import { base } from './base.js';

/**
 * ESLint config for Node.js workspaces (API, workers, shared packages).
 *
 * @param {{ tsconfigRootDir: string }} options
 */
export function node(options) {
  return defineConfig(base(options), {
    languageOptions: { globals: globals.node },
  });
}
