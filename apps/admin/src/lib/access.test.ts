import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { roleForPath, SECTION_GROUPS, sectionsFor } from './access';
import { safeNextPath } from './next-path';

const paths = (role: Parameters<typeof sectionsFor>[0]) =>
  sectionsFor(role).flatMap((group) => group.sections.map(({ path }) => path));

describe('sectionsFor', () => {
  it('shows each role what it may open', () => {
    const everyone = ['/', '/queue', '/listings', '/users', '/reports', '/appeals'];
    expect(paths('moderator')).toEqual([...everyone, '/banned-terms']);
    expect(paths('senior_moderator')).toEqual([...everyone, '/banned-terms']);
    expect(paths('admin')).toEqual([
      ...everyone,
      '/catalog',
      '/locations',
      '/banned-terms',
      '/audit-log',
    ]);
  });
});

describe('roleForPath', () => {
  it('covers everything below a section, and nothing that only looks like it', () => {
    expect(roleForPath('/catalog')).toBe('admin');
    expect(roleForPath('/catalog/phones/edit')).toBe('admin');
    expect(roleForPath('/catalogue')).toBe('moderator');
    expect(roleForPath('/queue')).toBe('moderator');
  });

  it.each(SECTION_GROUPS.flatMap((group) => group.sections.map(({ path }) => path)))(
    'the page %s checks the role itself too',
    (path) => {
      const file = join(import.meta.dirname, '..', 'app', '(panel)', path, 'page.tsx');
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, 'utf8')).toContain(`await openSection('${path}');`);
    },
  );
});

describe('safeNextPath', () => {
  it.each([
    ['/users?q=a&b=1', '/users?q=a&b=1'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['/.//evil.example', '/'],
    ['/\t/evil.example', '/'],
    ['https://evil.example', '/'],
    ['javascript:alert(1)', '/'],
    ['/login?next=/x', '/'],
    ['/api/auth/logout', '/'],
    [undefined, '/'],
    [['/a', '/b'], '/'],
  ])('%j → %s', (value, expected) => {
    expect(safeNextPath(value)).toBe(expected);
  });
});
