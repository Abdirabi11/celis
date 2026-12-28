import { defineConfig } from 'vitest/config';

/**
 * Shared Vitest settings. Workspaces merge this with `mergeConfig`.
 * Unit tests sit next to the code (`src/**\/*.test.ts`). End-to-end tests
 * live in `test/**\/*.e2e.test.ts` and run only through `test:e2e`.
 */
export const baseConfig = defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'test/**/*.e2e.test.ts'],
    environment: 'node',
    restoreMocks: true,
    clearMocks: true,
    passWithNoTests: false,
  },
});

export const e2eConfig = defineConfig({
  test: {
    include: ['test/**/*.e2e.test.ts'],
    environment: 'node',
    restoreMocks: true,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
