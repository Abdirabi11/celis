import { describe, expect, it } from 'vitest';

import { contentSecurityPolicy } from './csp';

const MEDIA = 'https://media.test';

describe('contentSecurityPolicy', () => {
  it('has a new nonce each time', () => {
    expect(contentSecurityPolicy(MEDIA)).not.toBe(contentSecurityPolicy(MEDIA));
  });

  it('allows no inline scripts, and eval only in development', () => {
    const scripts = (policy: string) => /script-src ([^;]+)/.exec(policy)?.[1];
    expect(scripts(contentSecurityPolicy(MEDIA, 'n', false))).toBe(
      "'self' 'nonce-n' 'strict-dynamic'",
    );
    expect(scripts(contentSecurityPolicy(MEDIA, 'n', true))).toContain("'unsafe-eval'");
  });

  it('allows photos from the media server, but nothing else from there', () => {
    const directives = contentSecurityPolicy(MEDIA)
      .split(';')
      .filter((directive) => directive.includes(MEDIA));
    expect(directives).toHaveLength(1);
    expect(directives[0]).toContain('img-src');
  });
});
