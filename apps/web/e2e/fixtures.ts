import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

/** One grey pixel, for every photo: nobody answers at http://media.test. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mOsrwcAAYkBCFwgQ6kAAAAASUVORK5CYII=',
  'base64',
);

export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.route('http://media.test/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL }),
    );
    await provide(context);
  },
});
