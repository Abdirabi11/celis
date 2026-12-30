import { expect, it } from 'vitest';

import { parseConfig } from './config';

const env = {
  API_URL: 'http://localhost:3000',
  SESSION_SECRET: Buffer.alloc(32, 7).toString('base64'),
};

it('reads the settings', () => {
  expect(parseConfig(env)).toEqual({
    apiUrl: env.API_URL,
    sessionKey: new Uint8Array(32).fill(7),
  });
});

it('lists every problem, without the values', () => {
  const read = () => parseConfig({ API_URL: 'ftp://host', SESSION_SECRET: 'replace-me' });
  expect(read).toThrow(/API_URL[\s\S]*SESSION_SECRET: must be 32 bytes/);
  expect(read).not.toThrow(/replace-me|ftp/);
});
