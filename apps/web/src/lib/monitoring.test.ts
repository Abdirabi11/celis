import { afterEach, expect, it, vi } from 'vitest';

import { onRequestError } from '@/instrumentation';

import { captureError, setReporter } from './monitoring';

afterEach(() => {
  setReporter(null);
});

it('does nothing until something is connected', () => {
  expect(() => {
    captureError(new Error('x'), { source: 'page' });
  }).not.toThrow();
});

it('reports errors of the server without what people searched for', async () => {
  const reporter = vi.fn();
  setReporter(reporter);
  const error = new Error('x');
  await onRequestError(
    error,
    { path: '/so/search?q=0612345678', method: 'GET', headers: {} },
    {
      routerKind: 'App Router',
      routePath: '/[locale]/search',
      routeType: 'render',
      renderSource: 'react-server-components',
      revalidateReason: undefined,
    },
  );
  expect(reporter).toHaveBeenCalledExactlyOnceWith(error, {
    source: 'server',
    path: '/so/search',
    route: '/[locale]/search',
  });
});

it('a broken reporter breaks nothing else', () => {
  setReporter(() => {
    throw new Error('down');
  });
  expect(() => {
    captureError(new Error('x'), { source: 'script' });
  }).not.toThrow();
});
