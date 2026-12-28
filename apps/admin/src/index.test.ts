import { describe, expect, it } from 'vitest';

import { APP_NAME } from './index.js';

describe('@celis/admin placeholder', () => {
  it('exposes the app name', () => {
    expect(APP_NAME).toBe('celis-admin');
  });
});
