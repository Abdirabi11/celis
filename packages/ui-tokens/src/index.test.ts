import { describe, expect, it } from 'vitest';

import { TOKENS_VERSION } from './index.js';

describe('@celis/ui-tokens', () => {
  it('exposes a version', () => {
    expect(TOKENS_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
