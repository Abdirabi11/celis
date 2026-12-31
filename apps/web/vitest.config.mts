import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, mergeConfig } from 'vitest/config';

import { baseConfig } from '@celis/config/vitest';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

// Component tests start with `// @vitest-environment jsdom`; the rest runs in Node.
export default mergeConfig(
  baseConfig,
  defineConfig({
    plugins: [react()],
    resolve: {
      alias: {
        '@': path('./src'),
        // Outside Next.js this package only throws.
        'server-only': path('./src/test/empty.ts'),
      },
    },
    test: {
      // Typing into forms is slow on a busy computer.
      testTimeout: 20_000,
      setupFiles: ['src/test/setup.ts'],
      // next-intl imports next/server without an extension, which only Vite resolves.
      server: { deps: { inline: ['next-intl'] } },
      env: {
        API_URL: 'http://api.test',
        SITE_URL: 'https://celis.test',
        MEDIA_ORIGIN: 'https://media.test',
        UPLOAD_ORIGIN: 'https://uploads.test',
        SESSION_SECRET: Buffer.alloc(32, 1).toString('base64'),
      },
    },
  }),
);
