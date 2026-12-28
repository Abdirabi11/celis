import { describe, expect, it } from 'vitest';

import { uuidv7 } from '../../../common/ids/uuidv7.js';

import {
  createMagicLinkToken,
  hashesMatch,
  magicLinkUrl,
  parseMagicLinkToken,
} from './magic-link-token.js';

describe('magic link tokens', () => {
  it('round-trips the request ID and the secret hash', () => {
    const id = uuidv7();
    const { token, secretHash } = createMagicLinkToken(id);
    expect(token).toMatch(/^[A-Za-z0-9_-]{64}$/);
    expect(parseMagicLinkToken(token)).toEqual({ requestId: id, secretHash });
    expect(token).not.toContain(secretHash);
  });

  it('is different every time and rejects malformed tokens', () => {
    const id = uuidv7();
    const [a, b] = [createMagicLinkToken(id), createMagicLinkToken(id)];
    expect(a.token).not.toBe(b.token);
    expect(hashesMatch(a.secretHash, b.secretHash)).toBe(false);
    expect(hashesMatch(a.secretHash, a.secretHash)).toBe(true);
    expect(parseMagicLinkToken('short')).toBeNull();
  });

  it('puts the token in the URL fragment, never in the path or query', () => {
    const url = new URL(magicLinkUrl('https://celis.so/auth/email?x=1', 'tok', 'link'));
    expect(url.search).toBe('?x=1');
    expect(url.hash).toBe('#token=tok&purpose=link');
  });
});
