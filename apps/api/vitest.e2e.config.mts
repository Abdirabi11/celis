import { defineConfig, mergeConfig } from 'vitest/config';

import { e2eConfig } from '@celis/config/vitest';

// End-to-end and database tests: test/**/*.e2e.test.ts.
// They need the local Postgres (`pnpm infra:up`) or DATABASE_URL pointing at a server
// where the user may CREATE DATABASE. Each run uses its own throwaway database.
export default mergeConfig(e2eConfig, defineConfig({ test: { fileParallelism: false } }));
