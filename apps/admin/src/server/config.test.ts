import { describe, expect, it } from 'vitest';

import { parseConfig } from './config';

const valid = {
  API_URL: 'http://localhost:3000',
  SESSION_SECRET: Buffer.alloc(32, 7).toString('base64'),
  APP_ENV: 'production',
  MEDIA_PUBLIC_BASE_URL: 'https://media.test/photos',
};

describe('parseConfig', () => {
  it('reads the environment', () => {
    expect(parseConfig(valid)).toMatchObject({
      apiUrl: valid.API_URL,
      appEnv: 'production',
      mediaOrigin: 'https://media.test',
    });
    expect(parseConfig(valid).sessionKey).toHaveLength(32);
  });

  it('lists every problem without the values', () => {
    const wrong = () => parseConfig({ API_URL: 'ftp://x', SESSION_SECRET: 'too-short' });
    expect(wrong).toThrow(/API_URL[\s\S]*SESSION_SECRET[\s\S]*APP_ENV/);
    expect(wrong).not.toThrow(/too-short/);
  });
});
