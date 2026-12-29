import { defineConfig, mergeConfig } from 'vitest/config';

import { e2eConfig } from '@celis/config/vitest';

// End-to-end and database tests: test/**/*.e2e.test.ts. They need only Docker:
// services.ts starts Postgres, Redis, Meilisearch and MinIO for the run.
export default mergeConfig(
  e2eConfig,
  defineConfig({
    test: {
      fileParallelism: false,
      globalSetup: ['test/support/services.ts'],
      setupFiles: ['test/support/use-services.ts'],
      teardownTimeout: 60_000,
    },
  }),
);
