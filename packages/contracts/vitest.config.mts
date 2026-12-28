import { defineConfig, mergeConfig } from 'vitest/config';

import { baseConfig } from '@celis/config/vitest';

// `pnpm test` fails unless the attribute validator is fully covered: web, mobile
// and the API all rely on it.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: ['src/catalog/attribute-validator.ts'],
        reporter: ['text'],
        thresholds: { branches: 100, functions: 100, lines: 100, statements: 100 },
      },
    },
  }),
);
